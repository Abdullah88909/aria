#!/usr/bin/env python3
# Tests for scripts/mule-graph.py: a tiny made-up Mule app (exact expectations) plus the real app (key facts).
# Run: python3 tests/test_mule_graph.py   (exit 0 = all pass, exit 1 = something failed)
import importlib.util, json, os, subprocess, sys, tempfile

# Repo root and the script under test.
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(REPO, 'scripts', 'mule-graph.py')

# A minimal Mule app: one routed flow that stores to an Object Store, writes a Salesforce Task and runs a .dwl.
FIXTURE = '''<?xml version="1.0" encoding="UTF-8"?>
<mule xmlns="http://www.mulesoft.org/schema/mule/core"
      xmlns:http="http://www.mulesoft.org/schema/mule/http"
      xmlns:ee="http://www.mulesoft.org/schema/mule/ee/core"
      xmlns:os="http://www.mulesoft.org/schema/mule/os"
      xmlns:salesforce="http://www.mulesoft.org/schema/mule/salesforce">
  <os:object-store name="Demo_Store" persistent="true" />
  <flow name="router">
    <http:listener config-ref="L" path="/*" />
    <choice>
      <when expression="#[attributes.method == 'POST' and attributes.requestPath == '/api/v1/demo']">
        <flow-ref name="demo-flow" />
      </when>
    </choice>
  </flow>
  <flow name="demo-flow">
    <ee:transform><ee:message><ee:set-payload resource="dw/demo-records.dwl" /></ee:message></ee:transform>
    <os:store key="k" objectStore="Demo_Store"><os:value>#[payload]</os:value></os:store>
    <salesforce:create config-ref="SF" type="Task"><salesforce:records>#[payload]</salesforce:records></salesforce:create>
  </flow>
</mule>
'''

fails = []


def check(name, cond):
    # Print one PASS/FAIL line and remember failures.
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond:
        fails.append(name)


def run(mule_dir):
    # Run the script as a CLI (the way people use it) and load its JSON.
    out = os.path.join(tempfile.mkdtemp(), 'g.json')
    r = subprocess.run([sys.executable, SCRIPT, mule_dir, '-o', out], capture_output=True, text=True)
    check(f'script exits 0 on {os.path.basename(mule_dir)}', r.returncode == 0)
    return json.load(open(out))


def edges(g):
    # Set of (source, relation, target) for easy assertions.
    return {(l['source'], l['relation'], l['target']) for l in g['links']}


# --- Fixture: exact expectations.
d = tempfile.mkdtemp()
open(os.path.join(d, 'demo.xml'), 'w').write(FIXTURE)
g = run(d)
e = edges(g)
ids = {n['id'] for n in g['nodes']}
check('fixture: node-link schema keys',{'nodes', 'links', 'graph'} <= set(g) and g['graph']['schema_version'] == 1)
check('fixture: route node "POST /api/v1/demo" routes to demo-flow', ('mule_route_post_api_v1_demo', 'routes_to', 'mule_flow_demo_flow') in e)
check('fixture: router calls demo-flow', ('mule_flow_router', 'calls', 'mule_flow_demo_flow') in e)
check('fixture: demo-flow uses demo-records.dwl', ('mule_flow_demo_flow', 'uses_script', 'mule_dw_demo_records_dwl') in e)
check('fixture: demo-flow writes Demo_Store', ('mule_flow_demo_flow', 'writes_store', 'mule_os_demo_store') in e)
check('fixture: demo-flow creates a Salesforce Task', ('mule_flow_demo_flow', 'creates_salesforce', 'mule_sf_task') in e)
check('fixture: listener triggers router', ('mule_listener_', 'triggers', 'mule_flow_router') in e)
check('fixture: no edge points at a missing node', all(l['source'] in ids and l['target'] in ids for l in g['links']))
check('fixture: deterministic (second run identical)', run(d) == g)

# --- Real app: the facts the graph must answer.
real = run(os.path.join(REPO, 'aria-mule', 'src', 'main', 'mule'))
re_ = edges(real)
dwl = {f for f in os.listdir(os.path.join(REPO, 'aria-mule', 'src', 'main', 'resources', 'dw')) if f.endswith('.dwl')}
mapped = {n['label'] for n in real['nodes'] if n['metadata']['mule_kind'] == 'dataweave'}
check('real: every .dwl a flow uses exists on disk', mapped <= dwl)
check('real: the crm sync flow creates a Salesforce Task', any(r == 'creates_salesforce' and t == 'mule_sf_task' for _, r, t in re_))
check('real: POST /api/v1/crm/sync is a route', 'mule_route_post_api_v1_crm_sync' in {n['id'] for n in real['nodes']})
check('real: signals-ai-verify.dwl has a caller', any(t == 'mule_dw_signals_ai_verify_dwl' for _, _, t in re_))

# --- --explain: the everyday use. It must name the caller with file:line, and exit 4 for an unknown name.
x = subprocess.run([sys.executable, SCRIPT, '--explain', 'signals-ai-verify.dwl'], capture_output=True, text=True)
check('explain: signals-ai-verify.dwl shows its calling flow with file:line',
      x.returncode == 0 and '<- aria-signals-ai-read  [uses_script]  aria-mule/src/main/mule/signals-ai.xml:' in x.stdout)
y = subprocess.run([sys.executable, SCRIPT, '--explain', 'no-such-thing-xyz'], capture_output=True, text=True)
check('explain: unknown name exits 4', y.returncode == 4)

print('RESULT:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
