#!/usr/bin/env python3
# Map ARIA's Mule app from its flow XML: what calls what, which .dwl each flow runs, what it writes.
# Deterministic: no network, no model, same input -> same output. Cheaper than grepping 15 XML files.
# Run: python3 scripts/mule-graph.py --explain signals-ai-verify.dwl   (callers and callees of a node)
#      python3 scripts/mule-graph.py --explain "Salesforce Task"
#      python3 scripts/mule-graph.py [mule_dir] -o out.json             (the whole graph as JSON)
#      default mule_dir = aria-mule/src/main/mule
# Captures: flows and sub-flows, flow-refs, HTTP routes (from main.xml's choice), MCP tools,
# DataWeave resources (.dwl), Object Stores, HTTP requests, Salesforce operations.
# The JSON uses the common node-link shape (nodes + links), so graph tools can load it.
import json, os, re, sys
import xml.etree.ElementTree as ET

# Repo root = the folder above scripts/.
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def local(tag):
    # "{namespace}flow" -> "flow"; also return the namespace prefix we care about.
    return tag.rsplit('}', 1)[-1]


def ns(tag):
    # The namespace URI of a tag, or "" for the core Mule namespace without braces.
    return tag[1:].split('}', 1)[0] if tag.startswith('{') else ''


def kind(tag):
    # Short connector name from the namespace URI, e.g. ".../salesforce" -> "salesforce".
    uri = ns(tag)
    return uri.rstrip('/').rsplit('/', 1)[-1] if uri else 'core'


def slug(text):
    # A stable, readable id fragment: lower case, non-alphanumerics -> "_".
    return re.sub(r'[^a-z0-9]+', '_', text.lower()).strip('_')


class Graph:
    # Collects nodes and links in node-link format.
    def __init__(self):
        self.nodes, self.links, self._ids, self._edges = [], [], set(), set()

    def node(self, nid, label, src, line, ntype):
        # Add a node once; the first sighting wins (it carries the defining file and line).
        if nid not in self._ids:
            self._ids.add(nid)
            self.nodes.append({'id': nid, 'label': label, 'norm_label': label.lower(), 'file_type': 'code',
                               '_origin': 'mule-graph', 'source_file': src, 'source_location': f'L{line}',
                               'metadata': {'mule_kind': ntype}})
        return nid

    def link(self, a, b, relation, src, line):
        # Add one directed edge (deduplicated by endpoints + relation).
        key = (a, b, relation)
        if key not in self._edges:
            self._edges.add(key)
            self.links.append({'source': a, 'target': b, '_src': a, '_tgt': b, 'relation': relation,
                               'confidence': 'EXTRACTED', 'confidence_score': 1.0, 'weight': 1.0,
                               '_origin': 'mule-graph', 'source_file': src, 'source_location': f'L{line}'})

    def data(self):
        # Node-link JSON (schema_version 1).
        return {'directed': True, 'multigraph': False, 'graph': {'schema_version': 1, 'producer': 'scripts/mule-graph.py'},
                'nodes': self.nodes, 'links': self.links, 'hyperedges': []}


def line_of(text, needle, default=1):
    # 1-based line number of the first occurrence of needle (ElementTree has no line numbers).
    i = text.find(needle)
    return text.count('\n', 0, i) + 1 if i >= 0 else default


def route_of(expr):
    # Read "METHOD PATH" out of a choice condition like attributes.method == 'POST' and attributes.requestPath == '/x'.
    m = re.search(r"method\s*==\s*'([A-Z]+)'", expr)
    p = re.search(r"requestPath\s*==\s*'([^']+)'", expr)
    s = re.search(r"startsWith\s*'([^']+)'", expr)
    path = p.group(1) if p else (s.group(1) + '*' if s else None)
    return f"{m.group(1) if m else 'ANY'} {path}" if path else None


def build(mule_dir):
    g = Graph()
    for fname in sorted(f for f in os.listdir(mule_dir) if f.endswith('.xml')):
        path = os.path.join(mule_dir, fname)
        text = open(path, encoding='utf-8').read()
        src = os.path.relpath(path, REPO)
        root = ET.fromstring(text)
        # The XML file itself, so the graph ties flows back to their file.
        fnode = g.node('mule_file_' + slug(fname), fname, src, 1, 'file')
        # Object Store declarations (global elements).
        for el in root.iter():
            if local(el.tag) == 'object-store' and kind(el.tag) == 'os' and el.get('name'):
                g.node('mule_os_' + slug(el.get('name')), el.get('name'), src, line_of(text, f'name="{el.get("name")}"'), 'object_store')
        # Every flow and sub-flow, and what is inside it.
        for flow in root:
            if local(flow.tag) not in ('flow', 'sub-flow') or not flow.get('name'):
                continue
            name = flow.get('name')
            fl = line_of(text, f'name="{name}"')
            fid = g.node('mule_flow_' + slug(name), name, src, fl, local(flow.tag))
            g.link(fnode, fid, 'contains', src, fl)
            walk(g, flow, fid, text, src)
    return g


def walk(g, el, fid, text, src, route=None):
    # Visit everything under a flow, carrying the HTTP route of the enclosing <when>, if any.
    for child in el:
        t, k = local(child.tag), kind(child.tag)
        if t == 'when' and child.get('expression'):
            r = route_of(child.get('expression'))
            rid = None
            if r:
                rid = g.node('mule_route_' + slug(r), r, src, line_of(text, child.get('expression')[:60]), 'http_route')
                g.link(fid, rid, 'dispatches', src, line_of(text, child.get('expression')[:60]))
            walk(g, child, fid, text, src, rid or route)
            continue
        if t == 'flow-ref' and child.get('name'):
            target = 'mule_flow_' + slug(child.get('name'))
            ln = line_of(text, f'<flow-ref name="{child.get("name")}"')
            # Calls go from the enclosing route (if any) and from the flow.
            g.link(route or fid, target, 'routes_to' if route else 'calls', src, ln)
            if route:
                g.link(fid, target, 'calls', src, ln)
        elif child.get('resource', '').endswith('.dwl'):
            res = child.get('resource')
            did = g.node('mule_dw_' + slug(os.path.basename(res)), os.path.basename(res), 'aria-mule/src/main/resources/' + res, 1, 'dataweave')
            g.link(fid, did, 'uses_script', src, line_of(text, f'resource="{res}"'))
        elif t == 'tool-listener' and k == 'mcp' and child.get('name'):
            tid = g.node('mule_mcp_tool_' + slug(child.get('name')), 'MCP tool ' + child.get('name'), src, line_of(text, f'name="{child.get("name")}"'), 'mcp_tool')
            g.link(tid, fid, 'handled_by', src, line_of(text, f'name="{child.get("name")}"'))
        elif t == 'listener' and k == 'http' and child.get('path'):
            lid = g.node('mule_listener_' + slug(child.get('path')), 'HTTP listener ' + child.get('path'), src, line_of(text, f'path="{child.get("path")}"'), 'http_listener')
            g.link(lid, fid, 'triggers', src, line_of(text, f'path="{child.get("path")}"'))
        elif k == 'os' and t in ('store', 'retrieve', 'remove', 'contains', 'retrieve-all-keys') and child.get('objectStore'):
            os_id = 'mule_os_' + slug(child.get('objectStore'))
            g.link(fid, os_id, 'writes_store' if t in ('store', 'remove') else 'reads_store', src, line_of(text, f'objectStore="{child.get("objectStore")}"'))
        elif t == 'request' and k == 'http' and child.get('config-ref'):
            label = f"{child.get('config-ref')} {child.get('method', 'GET')} {child.get('path', '')}".strip()
            hid = g.node('mule_http_' + slug(label), label, src, line_of(text, f'path="{child.get("path", "")}"'), 'http_request')
            g.link(fid, hid, 'calls_http', src, line_of(text, f'path="{child.get("path", "")}"'))
        elif k == 'salesforce' and t in ('create', 'update', 'upsert', 'delete', 'query', 'salesforce-query'):
            obj = child.get('type') or (re.search(r'FROM\s+(\w+)', ''.join(child.itertext()) or '') or [None, 'SOQL'])[1]
            # Line of this operation: by its type="..." when present, else the first <salesforce:op>.
            ln = line_of(text, f'type="{obj}"') if child.get('type') else line_of(text, f'<salesforce:{t}')
            sid = g.node('mule_sf_' + slug(obj), 'Salesforce ' + obj, src, ln, 'salesforce_object')
            g.link(fid, sid, 'reads_salesforce' if 'query' in t else f'{t}s_salesforce', src, ln)
        # Keep walking: transforms, choices, scopes and error handlers hold more of the above.
        walk(g, child, fid, text, src, route)


def explain(g, name):
    # Print every node whose label matches name (case-insensitive), with its incoming and outgoing links.
    by_id = {n['id']: n for n in g.nodes}
    hits = [n for n in g.nodes if n['label'].lower() == name.lower()] or \
           [n for n in g.nodes if name.lower() in n['label'].lower()]
    for n in hits:
        print(f"{n['label']}  [{n['metadata']['mule_kind']}]  {n['source_file']}:{n['source_location'][1:]}")
        for l in g.links:
            if l['target'] == n['id']:
                print(f"  <- {by_id[l['source']]['label']}  [{l['relation']}]  {l['source_file']}:{l['source_location'][1:]}")
        for l in g.links:
            if l['source'] == n['id']:
                print(f"  -> {by_id[l['target']]['label']}  [{l['relation']}]  {l['source_file']}:{l['source_location'][1:]}")
    # Exit 4 when nothing matched, so scripts can tell "no such node" from an answer.
    return 0 if hits else 4


def main(argv):
    # Arguments: optional mule dir, optional -o output path, optional --explain NAME.
    mule_dir = os.path.join(REPO, 'aria-mule', 'src', 'main', 'mule')
    out, name = None, None
    args = list(argv)
    if '-o' in args:
        i = args.index('-o'); out = args[i + 1]; del args[i:i + 2]
    if '--explain' in args:
        i = args.index('--explain'); name = args[i + 1]; del args[i:i + 2]
    if args:
        mule_dir = args[0]
    g = build(mule_dir)
    if out:
        os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
        json.dump(g.data(), open(out, 'w'), indent=1)
        print(f'mule-graph: {len(g.nodes)} nodes, {len(g.links)} links -> {out}')
    if name:
        return explain(g, name)
    if not out:
        print(f'mule-graph: {len(g.nodes)} nodes, {len(g.links)} links (use --explain NAME or -o FILE)')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
