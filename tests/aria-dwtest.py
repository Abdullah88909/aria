#!/usr/bin/env python3
# Offline DataWeave chain test for ARIA 0.7.3 (no network, no secrets, no keys).
# Run from the repo: python3 tests/aria-dwtest.py            (repo root found from this file)
# Or:                python3 tests/aria-dwtest.py <repo root or old workspace folder>
# The DataWeave CLI comes from ARIA_DW_BIN, else `dw` on PATH, else the Mac workspace toolchain.
import json, os, shutil, subprocess, sys, tempfile, re
# The repo root (the folder holding aria-mule/).
REPO = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# An old-style workspace path (holding outputs/aria) still works.
if os.path.isdir(REPO + '/outputs/aria/aria-mule'): REPO = REPO + '/outputs/aria'
# The workspace two levels up (only used to find the local Mac toolchain).
WS = os.path.dirname(os.path.dirname(REPO))
# DataWeave scripts under test.
D = os.environ.get('ARIA_DW_DIR', REPO + '/aria-mule/src/main/resources/dw')
# DataWeave CLI binary.
DW = os.environ.get('ARIA_DW_BIN') or shutil.which('dw') or (WS + '/work/toolchain/dataweave/bin/dw')
# Use the local Java 17 toolchain only when it exists (CI already has JAVA_HOME).
env = dict(os.environ)
if os.path.isdir(WS + '/work/toolchain/jdk-17.0.21+9/Contents/Home'): env['JAVA_HOME'] = WS + '/work/toolchain/jdk-17.0.21+9/Contents/Home'
tmp = tempfile.mkdtemp(); fails = []
def run(script, payload, vars_, ext='json', attrs=None):
    src = open(f'{D}/{script}').read().replace('output application/java', 'output application/json')
    src = src.replace("p('ai.model')", '"claude-haiku-4-5-20251001"').replace("p('pipeline.ai.model')", '"claude-haiku-4-5-20251001"').replace('correlationId', '"cid-test"')
    # The DW CLI gives no ^mimeType; stand in what Mule sets from Content-Type (json files = application/json).
    src = src.replace('payload.^mimeType', '"application/json"' if ext == 'json' else '"text/plain"')
    open(f'{tmp}/s.dwl', 'w').write(src)
    pf = f'{tmp}/payload.{ext}'
    open(pf, 'w').write(payload if isinstance(payload, str) else json.dumps(payload))
    json.dump(vars_, open(f'{tmp}/vars.json', 'w'))
    json.dump(attrs or {}, open(f'{tmp}/attrs.json', 'w')); extra = ['-i', f'attributes={tmp}/attrs.json']
    r = subprocess.run([DW, 'run', '-i', f'payload={pf}', '-i', f'vars={tmp}/vars.json'] + extra + ['-f', f'{tmp}/s.dwl'], capture_output=True, text=True, env=env)
    try: return json.loads(r.stdout)
    except Exception: raise SystemExit(f'{script} FAILED: ' + re.sub(r'\x1b\[[0-9;]*m', '', r.stdout + r.stderr)[-800:])
def check(name, cond):
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond: fails.append(name)
# CRM must preserve the exact server-side discovery assessment.
ref = 'discover-' + 'a'*40
req = run('crm-sync-validate.dwl',{'domain':'example.com','profile':'demo','assessmentKey':ref,'expectedScore':65,'expectedTier':'B'}, {})
check('CRM accepts a discovery reference',req['ok'] and req['assessmentKey']==ref)
check('CRM rejects invalid cache references',not run('crm-sync-validate.dwl',{'domain':'example.com','assessmentKey':'other'}, {})['ok'])
fresh = dict(found=True,score=100,tier='A',icp_version='v1')
saved = dict(results=[dict(domain='example.com',score=65,tier='B',missing_data=['company_type'],data_coverage=65,breakdown=[])],meta=dict(icp=dict(profile='demo',version='v1')))
def crm_fit(request, data):
    return run('crm-assessment.dwl',{},dict(crmRequest=request,briefFit=fresh,crmDiscovery=json.dumps(data)))
fit = crm_fit(req,saved)
check('Discovery overrides a fresh 100 with saved 65',fit['score']==65 and fit['tier']=='B' and fit['missing_data']==['company_type'])
check('Expired discovery blocks writes',crm_fit(req,{})['stale'])
check('Different profile blocks writes',crm_fit(dict(req,profile='other'),saved)['stale'])
check('Different domain blocks writes',crm_fit(dict(req,domain='other.com'),saved)['stale'])
check('Non-discovery sync keeps the verified score',crm_fit({}, {})==fresh)
# AC-191-194: named recipients stay bound to the requested employer and role.
recipient_vars = {'apolloOrg': {'organization_id':'org1','facts':{'name':'Example Works'}},
                  'toolCall':{'title':'Founder / CEO','query':'example.com'}}
contact_fixture = {'id':'person1','name':'Ana Rivera','first_name':'Ana','title':'Co-Founder & CEO',
                   'organization':{'id':'org1','name':'Example Works'}}
recipient_query = run('outreach-people-query.dwl',{},recipient_vars)
check('Role aliases use strict employer-scoped people search',recipient_query['organization_ids']==['org1'] and
      recipient_query['person_titles']==['founder','CEO','chief executive officer'] and recipient_query['include_similar_titles']==False)
recipients = run('outreach-contacts-response.dwl',{'people':[contact_fixture,contact_fixture,
    dict(contact_fixture,id='other',organization={'id':'other','name':'Other'}),
    dict(contact_fixture,id='assistant',title='Executive Assistant to CEO'),
    dict(contact_fixture,id='former',title='Former CEO'),
    dict(contact_fixture,id='wrong',title='Head of Marketing')]},recipient_vars)
check('Recipient results reject other employers and roles and deduplicate people',len(recipients['contacts'])==1 and recipients['contacts'][0]['first_name']=='Ana')
masked = dict(contact_fixture,id='person2',name=None,first_name='Sam',last_name_obfuscated='S***')
check('Masked surnames are never guessed',run('outreach-contacts-response.dwl',{'people':[masked]},recipient_vars)['contacts'][0]['name']=='Sam')
check('Empty people results remain distinct from malformed replies',run('outreach-contacts-response.dwl',{'people':[]},recipient_vars)['status']=='no_confirmed_matches' and run('outreach-contacts-response.dwl',{},recipient_vars)['status']=='unreadable')
check('Extra contacts are disclosed',run('outreach-contacts-response.dwl',{'people':[contact_fixture],'total_entries':30},recipient_vars)['has_more'])
# Provider failures stay actionable without exposing raw response data or blaming all 422s on credits.
credit_failure = run('apollo-failure.dwl', {'error':'Insufficient credits', 'private_value':'DO_NOT_RETURN'}, {'apolloStatus':422})
check('Apollo exhausted credits has a safe actionable explanation', credit_failure['reason']=='credits' and 'renewal' in credit_failure['message'] and 'DO_NOT_RETURN' not in json.dumps(credit_failure))
check('Apollo validation rejection does not falsely claim exhausted credits', run('apollo-failure.dwl', {'message':'Invalid domain'}, {'apolloStatus':422})['reason']=='rejected')
check('Apollo rate limit is distinct from credit exhaustion', run('apollo-failure.dwl', {}, {'apolloStatus':429})['reason']=='rate_limit')
check('Apollo access rejection points to API permissions', run('apollo-failure.dwl', {}, {'apolloStatus':403})['reason']=='access')
check('Apollo malformed error body cannot crash error handling', run('apollo-failure.dwl', '<html>Unavailable</html>', {'apolloStatus':503}, ext='txt')['reason']=='unavailable')
check('Apollo structured error fields cannot crash error handling', run('apollo-failure.dwl', {'error':{'message':'bad'},'message':[]}, {'apolloStatus':422})['reason']=='rejected')
# Execute the actual route predicate: a valid domain without a role must not invoke Apollo.
import xml.etree.ElementTree as ET
# UNKNOWN is reported in logs but is not a registered catchable Mule error type.
tool_xml = ET.parse(REPO+'/aria-mule/src/main/mule/tools.xml').getroot()
check('Apollo handlers use registered error types so the app can start', all('MULE:UNKNOWN' not in element.get('type','').split(',') for element in tool_xml.iter() if element.tag.endswith(('on-error-continue','on-error-propagate'))))
# A green deployment must mean startup was verified, not only that upload succeeded.
pom_xml = ET.parse(REPO+'/aria-mule/pom.xml').getroot()
check('CloudHub deployment waits for startup verification', pom_xml.find('{http://maven.apache.org/POM/4.0.0}properties/{http://maven.apache.org/POM/4.0.0}deploy.skipVerification').text=='false')
contact_flow = ET.parse(REPO+'/aria-mule/src/main/mule/outreach.xml').getroot().find("{http://www.mulesoft.org/schema/mule/core}flow[@name='aria-outreach-contacts-http']")
reject_role = contact_flow.find('{http://www.mulesoft.org/schema/mule/core}choice/{http://www.mulesoft.org/schema/mule/core}when').get('expression')[2:-1]
predicate_path = tmp+'/contact-predicate.dwl'
open(predicate_path,'w').write('%dw 2.0\noutput application/json\n---\n'+reject_role)
check('Missing contact role is rejected before provider lookup', run(os.path.relpath(predicate_path,D),{}, {'outreachRequest':{'ok':True,'persona':None}}) is True)
check('Valid contact role passes the route predicate', run(os.path.relpath(predicate_path,D),{}, {'outreachRequest':{'ok':True,'persona':'Founder / CEO'}}) is False)
check('Invalid contact input remains rejected with a role', run(os.path.relpath(predicate_path,D),{}, {'outreachRequest':{'ok':False,'persona':'Founder / CEO'}}) is True)
# Realistic gateway reply #1: thinking block (null signature), text, tool_use; usage with extra/null fields.
reply1 = {"id": "msg_1", "type": "message", "role": "assistant", "model": "nvidia/nemotron-3.5-lightning-free",
  "content": [{"type": "thinking", "thinking": "I should search.", "signature": None},
              {"type": "text", "text": "Let me look that up."},
              {"type": "tool_use", "id": "toolu_01", "name": "web_search", "input": {"query": " latest Mule 4 runtime version "}}],
  "stop_reason": "tool_use", "stop_sequence": None,
  "usage": {"input_tokens": 312, "output_tokens": 88, "cache_read_input_tokens": None}}
# AC-156-158: Exa replaces Tavily — fixture uses Exa response shape.
exa_search = {"requestId": "r1", "resolvedSearchType": "neural",
  "results": [{"title": "Mule runtime release notes", "url": "https://docs.mulesoft.com/release-notes/mule-runtime/mule-4.10", "highlights": ["Mule 4.10 " * 55], "publishedDate": "2024-03-01", "score": 0.9},
              {"title": None, "url": "https://example.com/b", "highlights": [], "score": 0.5},
              "not-an-object",
              {"title": "Dup", "url": "https://docs.mulesoft.com/release-notes/mule-runtime/mule-4.10", "highlights": ["x"], "score": 0.4}]}
# Keep tavily name as alias so the existing loop-flow tests that reference it still work.
tavily = exa_search
v = {"validation": {"ok": True, "question": "What is the latest Mule 4 runtime version? Cite sources."}, "maxToolRounds": 3}
start = run('start-loop.dwl', {}, v)
check('start-loop: messages is a list with the question', isinstance(start['messages'], list) and start['messages'][0]['role'] == 'user')
v.update(messages=start['messages'], toolsUsed=start['toolsUsed'], sources=start['sources'], usage=start['usage'], round=1)
req1 = run('ask-model-request.dwl', {}, v)
check('round1 request: tool_choice auto, 1 message, tools=[web_search]', req1['tool_choice'] == {'type': 'auto'} and len(req1['messages']) == 1 and req1['tools'][0]['name'] == 'web_search')
v['reply'] = run('read-model-reply.dwl', reply1, v)
check('read-model-reply: keeps all 3 blocks incl thinking', [b['type'] for b in v['reply']['content']] == ['thinking', 'text', 'tool_use'])
check('read-model-reply: toolCalls has 1 call with object input', v['reply']['toolCalls'][0]['input'] == {'query': ' latest Mule 4 runtime version '})
check('read-model-reply: usage numbers', v['reply']['usage'] == {'input_tokens': 312, 'output_tokens': 88})
v['usage'] = run('add-usage.dwl', {}, v)
check('add-usage after call 1', v['usage'] == {'input_tokens': 312, 'output_tokens': 88})
v['toolCheck'] = run('validate-tool-calls.dwl', {}, v)
check('validate-tool-calls: ok, trimmed query', v['toolCheck'].get('ok') is True and v['toolCheck']['calls'][0] == {'id': 'toolu_01', 'name': 'web_search', 'query': 'latest Mule 4 runtime version'})
v['toolResults'] = []
v['toolCall'] = v['toolCheck']['calls'][0]
treq = run('web-search-request.dwl', {}, v)
# AC-157: Exa request shape — neural search with highlights, no Tavily fields.
check('exa request body', treq == {'query': 'latest Mule 4 runtime version', 'numResults': 5, 'type': 'neural', 'useAutoprompt': True, 'contents': {'highlights': {'numSentences': 2, 'highlightsPerUrl': 1}}})
# AC-157: date filter maps to startPublishedDate.
check('exa request startPublishedDate', run('web-search-request.dwl', {}, dict(v, searchSpec={'query': 'q', 'start_date': '2024-01-01'})).get('startPublishedDate') == '2024-01-01')
results = run('web-search-response.dwl', exa_search, v)
# AC-158: 3 objects kept (non-object dropped), only title/url/snippet, snippet<=500, empty highlights->"", published_date present on first result.
check('exa response: 3 objects kept, only title/url/snippet(+pub_date), snippet<=500, empty highlights->""',
      len(results) == 3
      and all(set(r.keys()) <= {'snippet', 'title', 'url', 'published_date'} for r in results)
      and len(results[0]['snippet']) == 500
      and results[1]['snippet'] == ''
      and results[0].get('published_date') == '2024-03-01')
check('exa response as raw text body', len(run('web-search-response.dwl', json.dumps(exa_search), v, ext='txt')) == 3)
check('exa response garbage body -> []', run('web-search-response.dwl', 'oops not json', v, ext='txt') == [])
rec = run('add-tool-result.dwl', results, v)
check('add-tool-result: tool_result linked to toolu_01, content is a string', rec['toolResults'][0]['type'] == 'tool_result' and rec['toolResults'][0]['tool_use_id'] == 'toolu_01' and isinstance(rec['toolResults'][0]['content'], str))
check('add-tool-result: sources deduped', rec['sources'] == ['https://docs.mulesoft.com/release-notes/mule-runtime/mule-4.10', 'https://example.com/b'])
v.update(toolResults=rec['toolResults'], toolsUsed=rec['toolsUsed'], sources=rec['sources'])
v['messages'] = run('add-tool-round.dwl', {}, v)
m = v['messages']
check('add-tool-round: 3 messages user/assistant/user', [x['role'] for x in m] == ['user', 'assistant', 'user'])
check('add-tool-round: assistant replays full content incl thinking + tool_use', [b['type'] for b in m[1]['content']] == ['thinking', 'text', 'tool_use'] and m[1]['content'][2]['id'] == 'toolu_01')
check('add-tool-round: user turn is tool_result list with matching id', m[2]['content'][0]['tool_use_id'] == m[1]['content'][2]['id'])
v['round'] = 2
req2 = run('ask-model-request.dwl', {}, v)
check('round2 request: valid body, 3 messages, tool_choice auto', len(req2['messages']) == 3 and req2['tool_choice'] == {'type': 'auto'})
v['round'] = 4
check('round4 request: tool_choice none', run('ask-model-request.dwl', {}, v)['tool_choice'] == {'type': 'none'})
v['round'] = 2
reply2 = {"model": "nvidia/nemotron-3.5-lightning-free", "content": [{"type": "thinking", "thinking": "done"}, {"type": "text", "text": "The latest is Mule 4.10 "}, {"type": "text", "text": None}, {"type": "text", "text": "[1]."}], "stop_reason": "end_turn", "usage": {"input_tokens": "500", "output_tokens": None}}
v['reply'] = run('read-model-reply.dwl', reply2, v)
check('reply2: text joined, null text skipped', v['reply']['text'] == 'The latest is Mule 4.10 [1].' and v['reply']['toolCalls'] == [])
v['usage'] = run('add-usage.dwl', {}, v)
check('usage summed with "500" text and null', v['usage'] == {'input_tokens': 812, 'output_tokens': 88})
final = run('ask-response.dwl', {}, v)
check('final response shape', all(k in final for k in ['answer', 'correlation_id', 'model', 'sources', 'tools_used', 'usage', 'pipeline']) and final['tools_used'] == [{'name': 'web_search', 'query': 'latest Mule 4 runtime version'}])
print('FINAL RESPONSE:', json.dumps(final)[:400])
# Edge cases for read-model-reply and validate-tool-calls.
check('edge: content null', run('read-model-reply.dwl', {"content": None, "usage": None}, v)['content'] == [])
check('edge: non-JSON text body', run('read-model-reply.dwl', 'upstream exploded', v, ext='txt')['text'] == '')
check('edge: error body type', run('read-model-reply.dwl', {"type": "error", "error": {"type": "rate_limit_error", "message": "slow down"}}, v)['errorType'] == 'rate_limit_error')
sr = run('read-model-reply.dwl', {"content": [{"type": "tool_use", "id": "t9", "name": "web_search", "input": "{\"query\": \"x\"}"}], "stop_reason": "tool_use"}, v)
check('edge: tool input sent as JSON text is parsed', sr['toolCalls'][0]['input'] == {'query': 'x'} and sr['content'][0]['input'] == {'query': 'x'})
def vt(calls):
    return run('validate-tool-calls.dwl', {}, dict(v, reply={'toolCalls': calls}))
check('edge: wrong tool -> TOOL_NOT_ALLOWED', vt([{'id': 'a', 'name': 'run_shell', 'input': {'cmd': 'ls'}}])['error'] == 'TOOL_NOT_ALLOWED')
check('edge: blank query -> TOOL_INPUT_INVALID', vt([{'id': 'a', 'name': 'web_search', 'input': {'query': '  '}}])['error'] == 'TOOL_INPUT_INVALID')
check('edge: 301 chars -> TOOL_INPUT_INVALID', vt([{'id': 'a', 'name': 'web_search', 'input': {'query': 'x' * 301}}])['error'] == 'TOOL_INPUT_INVALID')
check('edge: missing id -> TOOL_INPUT_INVALID', vt([{'name': 'web_search', 'input': {'query': 'x'}}])['error'] == 'TOOL_INPUT_INVALID')
check('edge: 11 calls -> TOOL_INPUT_INVALID', vt([{'id': str(i), 'name': 'web_search', 'input': {'query': 'q'}} for i in range(11)])['error'] == 'TOOL_INPUT_INVALID')
check('edge: input {} -> TOOL_INPUT_INVALID', vt([{'id': 'a', 'name': 'web_search', 'input': {}}])['error'] == 'TOOL_INPUT_INVALID')
# ---- 0.3.0: company_research (Clay) ----
vc = dict(v, clayEnabled=True)
def vtc(calls, enabled=True):
    return run('validate-tool-calls.dwl', {}, dict(v, clayEnabled=enabled, reply={'toolCalls': calls}))
ok = vtc([{'id': 'c1', 'name': 'company_research', 'input': {'domain': ' https://www.Stripe.com/about '}}, {'id': 'w1', 'name': 'web_search', 'input': {'query': 'stripe news'}}])
check('clay: domain tidied + web call kept', ok.get('ok') is True and ok['calls'] == [{'id': 'c1', 'name': 'company_research', 'query': 'stripe.com'}, {'id': 'w1', 'name': 'web_search', 'query': 'stripe news'}])
check('clay: disabled -> TOOL_NOT_ALLOWED', vtc([{'id': 'c1', 'name': 'company_research', 'input': {'domain': 'stripe.com'}}], enabled=False)['error'] == 'TOOL_NOT_ALLOWED')
for bad in ['stripe', 'a"b.com', 'x.com" or 1=1 "', '', '-bad.com', 'a' * 250 + '.com', 'exa mple.com']:
    check(f'clay: bad domain {bad[:20]!r} -> TOOL_INPUT_INVALID', vtc([{'id': 'c1', 'name': 'company_research', 'input': {'domain': bad}}])['error'] == 'TOOL_INPUT_INVALID')
check('clay: query field instead of domain -> TOOL_INPUT_INVALID', vtc([{'id': 'c1', 'name': 'company_research', 'input': {'query': 'stripe.com'}}])['error'] == 'TOOL_INPUT_INVALID')
check('clay: sub.domain.co.uk ok', vtc([{'id': 'c1', 'name': 'company_research', 'input': {'domain': 'shop.example.co.uk'}}]).get('ok') is True)
vc['toolCall'] = {'id': 'c1', 'name': 'company_research', 'query': 'stripe.com'}
check('clay search body', run('clay-search-request.dwl', {}, vc) == {'query': 'select from companies where domain = "stripe.com"'})
check('clay run body', run('clay-run-request.dwl', {}, vc) == {'limit': 1})
check('clay read id ok', run('clay-read-search.dwl', {'search_id': 'srch_AbC-123', 'source_type': 'companies'}, vc) == {'searchId': 'srch_AbC-123'})
check('clay read id unsafe -> null', run('clay-read-search.dwl', {'search_id': '../../me', 'source_type': 'companies'}, vc) == {'searchId': None})
check('clay read id garbage -> null', run('clay-read-search.dwl', 'not json', vc, ext='txt') == {'searchId': None})
clay_run = {"data": [{"clay_company_id": 12345, "name": "Stripe", "size": "5,001-10,000 employees", "type": "Privately Held", "domain": "stripe.com",
  "country": "United States", "industry": "Technology, Information and Internet", "location": "South San Francisco, California, United States",
  "description": "Stripe is a financial infrastructure platform for businesses. " * 20, "linkedin_url": "https://www.linkedin.com/company/stripe",
  "annual_revenue": "$1B+", "total_funding_amount_range_usd": 9400000000}],
  "has_more": False, "source_type": "companies", "exhaustion_reason": "query_limit", "period_quota": {"limit": 100, "used": 1, "remaining": 99, "resets_at": "2026-12-13T00:00:00Z"}}
prof = run('clay-company-response.dwl', clay_run, vc)
check('clay profile fields', prof['found'] is True and prof['name'] == 'Stripe' and prof['total_funding_usd'] == 9400000000 and len(prof['description']) == 400)
check('clay profile sources', prof['sources'] == ['https://stripe.com', 'https://www.linkedin.com/company/stripe'])
# Domain-style names must match without accepting a different company or a sub-brand.
for label, domain, expected in [('Eon.io', 'eon.io', True), ('EON.IO', 'eon.io', True), ('incident.io', 'incident.io', True), ('Eon.io Ventures', 'eon.io', False), ('Eon.io', 'other.io', False)]:
    reply = {'data': [{'name': label, 'domain': domain}], 'has_more': False}
    context = dict(vc, lookupDomain='eon.io' if domain == 'other.io' else domain)
    check(f'domain name identity {label} / {domain}', run('clay-company-response.dwl', reply, context)['found'] is expected)
    check(f'domain name picker {label} / {domain}', run('clay-pick-match.dwl', reply, context)['matched'] is expected)
nulls = run('clay-company-response.dwl', {"data": [{"clay_company_id": 1, "name": None, "size": None, "type": None, "domain": None, "country": None, "industry": None, "location": None, "description": None, "linkedin_url": None, "annual_revenue": None, "total_funding_amount_range_usd": None}], "has_more": False, "source_type": "companies"}, vc)
# 0.6.0: a row with no domain cannot be confirmed as the asked company, so it is not used (found false + match_warning).
check('clay profile all-null fields -> not used (0.6.0 exact domain match)', nulls['found'] is False and nulls['domain'] == 'stripe.com' and nulls['match_warning']['returned'] == [{'domain': None, 'name': None}])
check('clay no result -> found false', run('clay-company-response.dwl', {"data": [], "has_more": False, "source_type": "companies", "exhaustion_reason": "no_more_results"}, vc) == {'found': False, 'domain': 'stripe.com', 'sources': []})
check('clay garbage body -> found false', run('clay-company-response.dwl', 'oops', vc, ext='txt')['found'] is False)
vc.update(toolResults=[], toolsUsed=[{'name': 'web_search', 'query': 'q'}], sources=['https://a.com'])
rc = run('add-tool-result.dwl', prof, vc)
tr = json.loads(rc['toolResults'][0]['content'])
check('clay add-tool-result: id linked, content string without sources', rc['toolResults'][0]['tool_use_id'] == 'c1' and 'sources' not in tr and tr['name'] == 'Stripe')
check('clay add-tool-result: toolsUsed + sources merged', rc['toolsUsed'][-1] == {'name': 'company_research', 'query': 'stripe.com'} and rc['sources'] == ['https://a.com', 'https://stripe.com', 'https://www.linkedin.com/company/stripe'])
vc['round'] = 1
r_on = run('ask-model-request.dwl', {}, vc)
r_off = run('ask-model-request.dwl', {}, dict(vc, clayEnabled=False))
check('model request: 5 tools when Clay on, 1 when off', [t['name'] for t in r_on['tools']] == ['web_search', 'company_research', 'icp_score', 'buying_signals', 'discover_companies'] and [t['name'] for t in r_off['tools']] == ['web_search'])
check('model request: system prompt mentions company_research only when on', 'company_research' in r_on['system'] and 'company_research' not in r_off['system'])
# ---- 0.3.1: real Clay response shape, funding as number/text, steering prompt, time budget, logs ----
import time
# The live Stripe reply shape Muhammad saw on 2026-11-13 (field set and funding number are real; other values illustrative).
stripe_real = {"data": [{"clay_company_id": 3048112, "name": "Stripe", "size": "5,001-10,000 employees", "type": "Privately Held", "domain": "stripe.com",
  "country": "United States", "industry": "Technology, Information and Internet", "location": "South San Francisco, California",
  "description": "Stripe is a financial infrastructure platform for businesses. Millions of companies use Stripe to accept payments and grow their revenue.",
  "linkedin_url": "https://www.linkedin.com/company/stripe", "annual_revenue": "$1B+", "total_funding_amount_range_usd": 705300000}],
  "has_more": True, "source_type": "companies", "period_quota": {"limit": 10000, "used": 3, "remaining": 9997, "resets_at": "2026-12-01T00:00:00.000Z"}}
pr = run('clay-company-response.dwl', stripe_real, vc)
check('real Stripe reply: profile fields', pr['found'] is True and pr['name'] == 'Stripe' and pr['domain'] == 'stripe.com' and pr['size'] == '5,001-10,000 employees' and pr['type'] == 'Privately Held' and pr['country'] == 'United States' and pr['location'] == 'South San Francisco, California' and pr['annual_revenue'] == '$1B+')
check('real Stripe reply: funding number kept', pr['total_funding_usd'] == 705300000 and pr['total_funding_text'] is None)
check('real Stripe reply: source label + sources', pr['data_source'] == 'Clay company database' and pr['sources'] == ['https://stripe.com', 'https://www.linkedin.com/company/stripe'])
check('real Stripe reply: no quota/ids leaked into profile', 'period_quota' not in pr and 'clay_company_id' not in pr and 'has_more' not in pr)
def fund(v):
    body = json.loads(json.dumps(stripe_real)); body['data'][0]['total_funding_amount_range_usd'] = v
    p = run('clay-company-response.dwl', body, vc); return (p['total_funding_usd'], p['total_funding_text'])
check('funding as text "705300000" -> number', fund('705300000') == (705300000, None))
check('funding as text "$705,300,000" -> number', fund('$705,300,000') == (705300000, None))
check('funding as range text -> kept as text', fund('$500M - $1B') == (None, '$500M - $1B'))
check('funding empty text -> both null', fund('') == (None, None))
check('funding object -> both null', fund({'min': 1}) == (None, None))
rt = run('add-tool-result.dwl', pr, dict(vc, toolResults=[], toolsUsed=[], sources=[]))
check('real Stripe add-tool-result: model sees funding + source label', json.loads(rt['toolResults'][0]['content'])['total_funding_usd'] == 705300000 and json.loads(rt['toolResults'][0]['content'])['data_source'] == 'Clay company database')
# Steering prompt and tool descriptions.
check('prompt: company_research FIRST + infer domain + cite both (Clay on)', 'FIRST call company_research' in r_on['system'] and 'infer its main web domain' in r_on['system'] and 'cite both' in r_on['system'])
check('tool descriptions: company_research says FIRST; web_search defers to it', 'Use this FIRST' in r_on['tools'][1]['description'] and 'call company_research first' in r_on['tools'][0]['description'])
check('Clay off: no company_research, icp_score or buying_signals anywhere in request', 'company_research' not in json.dumps(r_off) and 'icp_score' not in json.dumps(r_off) and 'buying_signals' not in json.dumps(r_off))
# Time budget plan.
nowms = lambda: int(time.time() * 1000)
def plan(round_, ago_s, clay=True):
    return run('model-call-plan.dwl', {}, {'round': round_, 'maxToolRounds': 3, 'clayEnabled': clay, 'askStartMs': nowms() - int(ago_s * 1000)})
p1 = plan(1, 0)
check('plan round 1: 90 s, not final, both tools offered', p1['timeoutMs'] == 90000 and p1['forceFinal'] is False and p1['toolsOffered'] == ['web_search', 'company_research', 'icp_score', 'buying_signals', 'discover_companies'])
check('plan Clay off: only web_search offered', plan(1, 0, clay=False)['toolsOffered'] == ['web_search'])
p2 = plan(2, 100)
check('plan at 100 s: timeout trimmed to ~70 s', 64000 <= p2['timeoutMs'] <= 70000 and p2['forceFinal'] is False)
p3 = plan(2, 160)
check('plan at 160 s: too late for tools -> final, up to 90 s', p3['forceFinal'] is True and p3['timeoutMs'] == 90000)
p4 = plan(4, 270)
check('plan at 270 s: final with 20 s floor', p4['forceFinal'] is True and p4['timeoutMs'] == 20000)
check('plan round 4 early: final', plan(4, 30)['forceFinal'] is True)
fr = run('ask-model-request.dwl', {}, dict(vc, round=1, plan={'forceFinal': True}))
check('model request: plan.forceFinal -> tool_choice none even on round 1', fr['tool_choice'] == {'type': 'none'})
# Chosen-tool names for the log.
two = {"content": [{"type": "tool_use", "id": "t1", "name": "company_research", "input": {"domain": "stripe.com"}}, {"type": "tool_use", "id": "t2", "name": "web_search", "input": {"query": "stripe news"}}], "stop_reason": "tool_use"}
check('log names: two tools', run('read-model-reply.dwl', two, v)['toolNames'] == 'company_research|web_search')
check('log names: text answer -> none', run('read-model-reply.dwl', {"content": [{"type": "text", "text": "hi"}], "stop_reason": "end_turn"}, v)['toolNames'] == 'none')
# ---- 0.5.0: ICP Scorer ----
ICP = json.load(open(REPO + '/aria-mule/src/main/resources/icp.json'))
crit = ICP['criteria']
check('icp.json: weights sum to 100', sum(c['weight'] for c in crit) == 100)
check('icp.json: name, version, tiers, unique ids', ICP.get('name') and ICP.get('version') and [t['tier'] for t in ICP['tiers']] == ['A', 'B', 'C', 'D'] and len({c['id'] for c in crit}) == len(crit))
check('icp.json: no band or group gives more than its weight', all(b['points'] <= c['weight'] for c in crit for b in (c.get('bands', []) + c.get('fallbackBands', []) + c.get('groups', []))))
vi = {'icp': ICP}
def score(profile, icp=None): return run('icp-score.dwl', profile, {'icp': icp or ICP})
def pts(r): return {b['criterion']: b['points'] for b in r['breakdown']}
# Real Stripe Clay reply (the one Muhammad saw live) -> normalized profile -> score.
stripe_live = {"data": [{"clay_company_id": 3048112, "name": "Stripe", "size": "5,001-10,000", "type": "Privately Held", "domain": "stripe.com",
  "country": "United States", "industry": "Technology, Information and Internet", "location": "South San Francisco, California",
  "description": "Stripe is a financial infrastructure platform for businesses.", "linkedin_url": "https://www.linkedin.com/company/stripe",
  "annual_revenue": "1B-10B", "total_funding_amount_range_usd": 705300000}],
  "has_more": True, "source_type": "companies", "period_quota": {"limit": 10000, "used": 4, "remaining": 9996, "resets_at": "2026-12-01T00:00:00.000Z"}}
sp = run('clay-company-response.dwl', stripe_live, dict(vc, lookupDomain='stripe.com'))
ss = score(sp)
print('STRIPE SCORE:', json.dumps({k: ss[k] for k in ('score', 'tier', 'missing_data')}), json.dumps([(b['criterion'], b['value'], b['points'], b['max'], b['reason']) for b in ss['breakdown']]))
check('Stripe: 75 / tier B', ss['score'] == 75 and ss['tier'] == 'B')
check('Stripe: points size 30, industry 10, revenue 20, region 15, tech 0', pts(ss) == {'employees': 30, 'industry': 10, 'revenue': 20, 'region': 15, 'tech_stack': 0})
check('Stripe: only tech_stack missing; icp version set', ss['missing_data'] == ['tech_stack'] and ss['icp_version'] == ICP['version'] and ss['icp_name'] == ICP['name'])
check('Stripe: breakdown rows have criterion/value/points/max/reason', all(set(b) >= {'criterion', 'value', 'points', 'max', 'reason'} for b in ss['breakdown']) and 'missing' not in ss['breakdown'][0])
sparse = score({'found': True, 'name': 'Acme', 'domain': 'acme.io', 'sources': ['https://acme.io']})
check('sparse profile: 0 / D, all 5 criteria missing', sparse['score'] == 0 and sparse['tier'] == 'D' and sparse['missing_data'] == ['employees', 'industry', 'revenue', 'region', 'tech_stack'])
bank = score({'found': True, 'name': 'Big US Bank', 'domain': 'bigbank.com', 'size': '10,001+ employees', 'industry': 'Banking', 'country': 'United States', 'annual_revenue': '10B-100B'})
check('large US bank: 90 / A (tech_stack missing)', bank['score'] == 90 and bank['tier'] == 'A' and bank['missing_data'] == ['tech_stack'])
bank_tech = score({'found': True, 'size': 25000, 'industry': 'Financial Services', 'country': 'Canada', 'annual_revenue': '$1B+', 'technologies': ['Salesforce', 'AWS']})
check('bank with Salesforce in tech list: 100 / A', bank_tech['score'] == 100 and bank_tech['tier'] == 'A' and bank_tech['missing_data'] == [])
startup = score({'found': True, 'name': 'Tiny', 'domain': 'tiny.io', 'size': '11-50 employees', 'industry': 'Software Development', 'country': 'Germany', 'annual_revenue': '1M-10M', 'total_funding_usd': 5000000})
check('small startup: 25 / D', startup['score'] == 25 and startup['tier'] == 'D' and pts(startup) == {'employees': 0, 'industry': 10, 'revenue': 0, 'region': 15, 'tech_stack': 0})
mid = score({'found': True, 'size': '201-500 employees', 'industry': 'Hospitals and Health Care', 'country': 'United Kingdom', 'annual_revenue': '100M-500M'})
check('mid-size UK hospital: 15+25+12+15 = 67 / B', mid['score'] == 67 and mid['tier'] == 'B')
fb = score({'found': True, 'size': '1,001-5,000', 'total_funding_usd': 705300000})
fbrev = [b for b in fb['breakdown'] if b['criterion'] == 'revenue'][0]
check('revenue missing -> funding fallback 12 pts, reason says so, not missing', fbrev['points'] == 12 and 'total_funding_usd' in fbrev['reason'] and 'revenue' not in fb['missing_data'])
odd = score({'found': True, 'size': 'Self-employed', 'country': 'Russia', 'industry': 'Restaurants', 'annual_revenue': 'unknown'})
check('unreadable size/revenue -> 0 + missing; Russia/Restaurants -> 0 not missing', pts(odd)['employees'] == 0 and 'employees' in odd['missing_data'] and 'revenue' in odd['missing_data'] and pts(odd)['region'] == 0 and 'region' not in odd['missing_data'] and pts(odd)['industry'] == 0)
check('region exact match: "US" counts, "Australia" does not', pts(score({'country': 'US'}))['region'] == 15 and pts(score({'country': 'Australia'}))['region'] == 0)
check('revenue text forms: "<1M"=0, "100M-500M"=12, "$1B+"=20, number 2e9=20', [pts(score({'annual_revenue': v}))['revenue'] for v in ['<1M', '100M-500M', '$1B+', 2000000000]] == [0, 12, 20, 20])
check('size forms: "501-1,000"=15, "1,001-5,000"=30, 150=0', [pts(score({'size': v}))['employees'] for v in ['501-1,000', '1,001-5,000', 150]] == [15, 30, 0])
def tier_at(n):
    cfg = {'name': 't', 'version': 't1', 'tiers': ICP['tiers'], 'criteria': [{'id': 'x', 'field': 'size', 'type': 'employee_bands', 'weight': 100, 'bands': [{'min': 0, 'points': n, 'label': 'fixed'}]}]}
    r = score({'size': '5'}, cfg); return (r['score'], r['tier'])
check('tier boundaries 0/39/40/59/60/79/80/100', [tier_at(n) for n in [0, 39, 40, 59, 60, 79, 80, 100]] == [(0, 'D'), (39, 'D'), (40, 'C'), (59, 'C'), (60, 'B'), (79, 'B'), (80, 'A'), (100, 'A')])
# Batch body validation.
bv = lambda body, ext='json': run('icp-batch-validate.dwl', body, {}, ext=ext)
check('batch: 0 domains -> 400 INVALID_REQUEST', bv({'domains': []})['error'] == 'INVALID_REQUEST')
check('batch: 11 domains -> 400 INVALID_REQUEST', bv({'domains': ['d%d.com' % i for i in range(11)]})['error'] == 'INVALID_REQUEST')
check('batch: 10 domains ok', bv({'domains': ['d%d.com' % i for i in range(10)]}).get('ok') is True)
check('batch: duplicates tidied + removed, order kept', bv({'domains': ['Stripe.com', 'https://www.stripe.com/pricing', 'salesforce.com', 'stripe.com']}) == {'ok': True, 'domains': ['stripe.com', 'salesforce.com'], 'icp': None, 'profile': None})
bad = bv({'domains': ['stripe.com', 'stripe', 'a b.com', 5]})
check('batch: bad domains -> 400 INVALID_DOMAIN listing them', bad['error'] == 'INVALID_DOMAIN' and bad['invalid'] == ['stripe', 'a b.com', '5'])
check('batch: no domains key / not a list / not JSON -> INVALID_REQUEST', bv({'domain': 'stripe.com'})['error'] == 'INVALID_REQUEST' and bv({'domains': 'stripe.com'})['error'] == 'INVALID_REQUEST' and bv('oops', ext='txt')['error'] == 'INVALID_REQUEST')
same = ['Stripe.com', 'http://www.example.co.uk/x', 'shop.example.com']
tool_side = run('validate-tool-calls.dwl', {}, dict(v, clayEnabled=True, reply={'toolCalls': [{'id': 'c%d' % i, 'name': 'company_research', 'input': {'domain': d}} for i, d in enumerate(same)]}))
check('batch validator tidies domains exactly like the tool validator', bv({'domains': same})['domains'] == [c['query'] for c in tool_side['calls']])
# Account context, rows, ranking.
acx = lambda **kw: run('account-context.dwl', {}, dict({'lookupDomain': 'stripe.com', 'clayError': None, 'clayStatus': 200, 'profile': sp, 'clayQuota': {'limit': 10000, 'used': 4, 'remaining': 9996, 'resets_at': 'x'}, 'accountCached': False}, **kw))
a_ok = acx()
check('account context ok: profile, quota, signals slot for module 2', a_ok['ok'] is True and a_ok['profile']['name'] == 'Stripe' and a_ok['quota']['remaining'] == 9996 and 'signals' in a_ok and a_ok['error'] is None)
check('account context errors: quota / time budget / other', acx(clayError='quota_exceeded', clayStatus=402)['error'] == {'code': 'CLAY_QUOTA_EXCEEDED', 'reason': 'quota_exceeded', 'status': 402} and acx(clayError='time_budget', clayStatus=None)['error']['code'] == 'SKIPPED_TIME_BUDGET' and acx(clayError='timeout')['error']['code'] == 'CLAY_FAILED' and acx(clayError='timeout')['profile'] is None)
rows = run('icp-add-result.dwl', {}, {'icpResults': [], 'account': a_ok, 'icpScore': ss})
rows = run('icp-add-result.dwl', {}, {'icpResults': rows, 'account': acx(lookupDomain='down.com', clayError='timeout', clayStatus=None), 'icpScore': None})
rows = run('icp-add-result.dwl', {}, {'icpResults': rows, 'account': acx(lookupDomain='none.io', profile={'found': False, 'domain': 'none.io', 'sources': []}), 'icpScore': None})
check('batch rows: scored / failed / not found, batch not failed', [r['domain'] for r in rows] == ['stripe.com', 'down.com', 'none.io'] and rows[0]['score'] == 75 and rows[0]['company'] == 'Stripe' and 'error' not in rows[0] and rows[1]['error']['code'] == 'CLAY_FAILED' and rows[1]['score'] is None and rows[2]['error']['code'] == 'CLAY_NOT_FOUND')
fake = [{'domain': 'a.com', 'score': 75}, {'domain': 'b.com', 'score': None, 'error': {'code': 'CLAY_FAILED'}}, {'domain': 'c.com', 'score': 90}, {'domain': 'd.com', 'score': 75}, {'domain': 'e.com', 'score': 10}]
br = run('icp-batch-response.dwl', {}, {'icpResults': fake, 'icp': ICP})
check('batch ranking: best first, ties keep sent order, errors left out', br['ranked'] == ['c.com', 'a.com', 'd.com', 'e.com'] and br['icp_version'] == ICP['version'] and br['correlation_id'] == 'cid-test' and len(br['results']) == 5)
# icp_score tool result for the AI, and how it is recorded.
tres = run('icp-tool-result.dwl', {}, {'account': a_ok, 'icpScore': ss, 'icp': ICP})
check('icp_score tool result: score + breakdown + key profile + sources + data note', tres['score'] == 75 and tres['tier'] == 'B' and tres['company']['industry'] == 'Technology, Information and Internet' and tres['sources'] == ['https://stripe.com', 'https://www.linkedin.com/company/stripe'] and 'out of date' in tres['data_note'])
check('icp_score tool result: not found -> no score', run('icp-tool-result.dwl', {}, {'account': acx(profile={'found': False, 'domain': 'none.io', 'sources': []}), 'icpScore': None, 'icp': ICP})['found'] is False)
rec = run('add-tool-result.dwl', tres, dict(vc, toolCall={'id': 'i1', 'name': 'icp_score', 'query': 'stripe.com'}, toolResults=[], toolsUsed=[], sources=[]))
check('icp_score recorded: tools_used + sources merged, model sees score', rec['toolsUsed'] == [{'name': 'icp_score', 'query': 'stripe.com'}] and rec['sources'] == ['https://stripe.com', 'https://www.linkedin.com/company/stripe'] and json.loads(rec['toolResults'][0]['content'])['score'] == 75)
ic = lambda calls, enabled=True: run('validate-tool-calls.dwl', {}, dict(v, clayEnabled=enabled, reply={'toolCalls': calls}))
check('allowlist: icp_score ok when Clay on (domain tidied)', ic([{'id': 'i1', 'name': 'icp_score', 'input': {'domain': 'https://www.Stripe.com/'}}]) == {'ok': True, 'calls': [{'id': 'i1', 'name': 'icp_score', 'query': 'stripe.com'}]})
check('allowlist: icp_score blocked when Clay off; bad domain rejected', ic([{'id': 'i1', 'name': 'icp_score', 'input': {'domain': 'stripe.com'}}], enabled=False)['error'] == 'TOOL_NOT_ALLOWED' and ic([{'id': 'i1', 'name': 'icp_score', 'input': {'domain': 'stripe'}}])['error'] == 'TOOL_INPUT_INVALID')
check('prompt: fit questions -> icp_score instead of company_research', 'call icp_score with the domain INSTEAD of company_research' in r_on['system'] and 'do not also call company_research' in r_on['tools'][2]['description'])
check('quota read from real reply', run('clay-read-quota.dwl', stripe_live, {}) == {'limit': 10000, 'used': 4, 'remaining': 9996, 'resets_at': '2026-12-01T00:00:00.000Z'} and run('clay-read-quota.dwl', 'oops', {}, ext='txt') is None)
check('cache read: found profile / not-found / garbage', run('clay-read-cached-profile.dwl', {}, {'cachedProfile': json.dumps(sp), 'lookupDomain': 'stripe.com'})['name'] == 'Stripe' and run('clay-read-cached-profile.dwl', {}, {'cachedProfile': json.dumps(sp), 'lookupDomain': 'other.com'}) is None and run('clay-read-cached-profile.dwl', {}, {'cachedProfile': '{"found": false, "domain": "x.io"}'}) is None and run('clay-read-cached-profile.dwl', {}, {'cachedProfile': '{oops'}) is None and run('clay-read-cached-profile.dwl', {}, {'cachedProfile': ''}) is None)
check('lookup domain var used by Clay search body', run('clay-search-request.dwl', {}, {'lookupDomain': 'salesforce.com'}) == {'query': 'select from companies where domain = "salesforce.com"'})
# ---- 0.6.0 Part A: exact domain match in the shared Clay lookup ----
vs = dict(vc, lookupDomain='salesforce.com')
trail = {"clay_company_id": 77, "name": "Trailhead by Salesforce", "size": "1,001-5,000", "domain": "trailhead.salesforce.com", "country": "United States", "industry": "E-Learning Providers", "linkedin_url": "https://www.linkedin.com/company/trailhead"}
sfdc = {"clay_company_id": 78, "name": "Salesforce", "size": "10,001+", "domain": "salesforce.com", "country": "United States", "industry": "Software Development", "annual_revenue": "10B-100B", "linkedin_url": "https://www.linkedin.com/company/salesforce"}
page1 = {"data": [trail], "has_more": True, "source_type": "companies"}
t1 = run('clay-company-response.dwl', page1, vs)
check('A: Trailhead for salesforce.com -> found false + match_warning naming it', t1['found'] is False and t1['domain'] == 'salesforce.com' and t1['match_warning']['requested'] == 'salesforce.com' and t1['match_warning']['returned'] == [{'domain': 'trailhead.salesforce.com', 'name': 'Trailhead by Salesforce'}])
pk1 = run('clay-pick-match.dwl', page1, vs)
check('A: pick-match asks for more on mismatch when has_more', pk1['matched'] is False and pk1['needMore'] is True and len(pk1['rows']) == 1)
check('A: widening run body asks for 4', run('clay-run-request.dwl', {}, dict(vs, clayRunLimit=4)) == {'limit': 4} and run('clay-run-request.dwl', {}, vs) == {'limit': 1})
t2 = run('clay-company-response.dwl', {"data": [dict(sfdc, domain='www.Salesforce.com/'), {"name": "Slack", "domain": "slack.com"}], "has_more": True}, dict(vs, clayPrevRows=[trail]))
check('A: exact match in the 2nd result (www/case/slash) -> Salesforce used', t2['found'] is True and t2['name'] == 'Salesforce' and t2['domain'] == 'salesforce.com' and 'match_warning' not in t2)
t3 = run('clay-company-response.dwl', {"data": [{"name": "Tableau", "domain": "tableau.com"}, {"name": "MuleSoft", "domain": "mulesoft.com"}, sfdc], "has_more": False}, dict(vs, clayPrevRows=[trail]))
check('A: exact match in the 4th row overall (3rd of page 2) -> Salesforce used', t3['found'] is True and t3['name'] == 'Salesforce')
t4body = {"data": [{"name": "Tableau", "domain": "tableau.com"}, {"name": "MuleSoft", "domain": "mulesoft.com"}], "has_more": False}
t4 = run('clay-company-response.dwl', t4body, dict(vs, clayPrevRows=[trail]))
check('A: no exact match anywhere -> found false, warning lists all 3 returned', t4['found'] is False and [r['domain'] for r in t4['match_warning']['returned']] == ['trailhead.salesforce.com', 'tableau.com', 'mulesoft.com'] and t4['sources'] == [])
check('A: pick-match stops when no more pages', run('clay-pick-match.dwl', t4body, dict(vs, clayPrevRows=[trail]))['needMore'] is False and run('clay-pick-match.dwl', {"data": [trail], "has_more": False}, vs)['needMore'] is False)
check('A: first row matches -> no widening', run('clay-pick-match.dwl', {"data": [sfdc], "has_more": True}, vs) == {'rows': [sfdc], 'matched': True, 'clearMatch': True, 'needMore': False})
for dom in ['WWW.Stripe.COM.', 'https://stripe.com/about', 'http://www.stripe.com:443/', 'Stripe.com']:
    body = json.loads(json.dumps(stripe_live)); body['data'][0]['domain'] = dom
    check(f'A: returned domain {dom!r} counts as stripe.com', run('clay-company-response.dwl', body, dict(vc, lookupDomain='stripe.com'))['found'] is True)
check('A (0.7.1): a sub-domain record counts only when its name fits (registrable domain rule)', run('clay-company-response.dwl', {"data": [dict(sfdc, domain='help.salesforce.com')]}, vs)['found'] is True and run('clay-company-response.dwl', {"data": [dict(sfdc, domain='help.salesforce.com', name='Help Desk Co')]}, vs)['found'] is False)
mis_acc = run('account-context.dwl', {}, {'lookupDomain': 'salesforce.com', 'clayError': None, 'clayStatus': 200, 'profile': t1, 'clayQuota': None, 'accountCached': False})
mrow = run('icp-add-result.dwl', {}, {'icpResults': [], 'account': mis_acc, 'icpScore': None, 'icp': ICP})[0]
check('A: ICP row for a mismatch: no score, CLAY_DOMAIN_MISMATCH, warning shown', mrow['score'] is None and mrow['error']['code'] == 'CLAY_DOMAIN_MISMATCH' and mrow['match_warning']['returned'][0]['name'] == 'Trailhead by Salesforce')
mtool = run('icp-tool-result.dwl', {}, {'account': mis_acc, 'icpScore': None, 'icp': ICP})
check('A: icp_score tool for a mismatch: not scored, says so, warning shown', mtool['found'] is False and mtool['score'] is None and 'different company' in mtool['message'] and mtool['match_warning']['requested'] == 'salesforce.com')
check('A: mismatch profile never comes back from the cache', run('clay-read-cached-profile.dwl', {}, {'cachedProfile': json.dumps(t1), 'lookupDomain': 'salesforce.com'}) is None)
# ---- 0.6.0 Part B: Buying Signal Detector ----
import calendar
NOW = calendar.timegm((2026, 11, 13, 12, 0, 0))
def rfc(days_ago):
    return time.strftime('%a, %d %b %Y %H:%M:%S GMT', time.gmtime(NOW - days_ago * 86400))
def tav(results):
    # AC-156-158: convert legacy Tavily-shaped test data to Exa shape before passing to web-search-response.dwl.
    exa_results = []
    for r in results:
        if isinstance(r, dict):
            er = dict(r)
            if 'content' in er:
                er['highlights'] = [er.pop('content')] if er['content'] else []
            if 'published_date' in er:
                er['publishedDate'] = er.pop('published_date')
            exa_results.append(er)
        else:
            exa_results.append(r)
    return run('web-search-response.dwl', {"query": "q", "results": exa_results, "response_time": 0.8}, v)
# AC-157: Exa request for a signal spec — topic is ignored (Exa has no topic param), start_date -> startPublishedDate.
spec_req = run('web-search-request.dwl', {}, dict(v, searchSpec={'query': 'Stripe news', 'topic': 'news', 'start_date': '2026-08-15'}))
check('B: Exa body for a signal: query + startPublishedDate, neural type, no Tavily fields',
      spec_req['query'] == 'Stripe news'
      and spec_req.get('startPublishedDate') == '2026-08-15'
      and spec_req.get('type') == 'neural'
      and spec_req.get('numResults') == 5
      and 'topic' not in spec_req
      and 'search_depth' not in spec_req)
check('B: plain web_search body unchanged when no signal spec', run('web-search-request.dwl', {}, v) == treq)
news_raw = [
  {"title": "Stripe launches stablecoin accounts in 101 countries", "url": "https://techcrunch.com/2026/10/30/stripe-stablecoin", "content": "Stripe said on Thursday ...", "score": 0.8, "published_date": rfc(14)},
  {"title": "Stripe Sessions recap: what Stripe announced", "url": "https://www.theverge.com/stripe-sessions", "content": "Stripe introduced ...", "score": 0.7, "published_date": rfc(40)},
  {"title": "Payments giant Stripe expands in Japan", "url": "https://www.reuters.com/technology/stripe-japan", "content": "Stripe Inc. is expanding ...", "score": 0.6, "published_date": rfc(60)},
  {"title": "Stripe 2025 annual letter", "url": "https://stripe.com/annual-updates/2025", "content": "Stripe processed ...", "score": 0.5, "published_date": rfc(200)},
  {"title": "Stripe docs", "url": "https://docs.stripe.com/", "content": "Stripe API reference", "score": 0.3}]
news_res = tav(news_raw)
check('B: Tavily response keeps published_date', news_res[0]['published_date'] == rfc(14) and 'published_date' not in news_res[4] and len(news_res) == 5)
fund_res = tav([{"title": "Stripe tender offer values the company at $106.7 billion", "url": "https://www.cnbc.com/2026/09/24/stripe-tender-offer.html", "content": "Stripe said its latest tender offer for employees values the company ...", "score": 0.9, "published_date": rfc(50)},
  {"title": "Stripe raises $694 million at $91.5 billion valuation", "url": "https://www.cnbc.com/2025/02/27/stripe-valuation.html", "content": "Stripe raised ...", "score": 0.8, "published_date": rfc(625)}])
hire_res = tav([{"title": "Jobs at Stripe | Stripe", "url": "https://stripe.com/jobs/search", "content": "Explore open roles at Stripe. We're hiring across engineering ...", "score": 0.9},
  {"title": "Stripe is hiring: 300 open positions in Dublin", "url": "https://www.siliconrepublic.com/careers/stripe-hiring-dublin", "content": "Stripe careers ...", "score": 0.7, "published_date": rfc(20)},
  {"title": "Adyen careers", "url": "https://careers.adyen.com", "content": "Join Adyen", "score": 0.2}])
tech_res = tav([{"title": "Stripe Connector for Salesforce Platform | Stripe Docs", "url": "https://docs.stripe.com/connectors/salesforce-platform", "content": "Sync Stripe data with Salesforce ...", "score": 0.9},
  {"title": "Revenue Systems Engineer - Stripe", "url": "https://boards.greenhouse.io/stripe/jobs/6123456", "content": "Experience with Salesforce CPQ and NetSuite ...", "score": 0.8},
  {"title": "ServiceNow Integration Services | Ramisun", "url": "https://ramisun.com/servicenow-integration-services/", "content": "We integrate Stripe, Salesforce and ServiceNow for clients ...", "score": 0.7},
  {"title": "Stripe and NetSuite integration", "url": "https://www.netsuite.com/portal/partners/stripe.shtml", "content": "Connect Stripe to Oracle NetSuite ERP ...", "score": 0.6},
  {"title": "Workday Adaptive Planning", "url": "https://www.workday.com/", "content": "Planning software", "score": 0.2}])
ok_all = lambda **kw: dict({'news': {'ok': True, 'results': news_res}, 'funding': {'ok': True, 'results': fund_res}, 'hiring': {'ok': True, 'results': hire_res}, 'tech': {'ok': True, 'results': tech_res}}, **kw)
det = lambda searches, acc=None, dom='stripe.com': run('signals-detect.dwl', {}, {'account': acc or a_ok, 'lookupDomain': dom, 'signalSearches': searches, 'signalNowSec': NOW})
sg = det(ok_all())
S = {x['signal']: x for x in sg['signals']}
check('B: six signals in fixed order with all fields', [x['signal'] for x in sg['signals']] == ['funding', 'hiring_surge', 'tech_gaps', 'website_traffic', 'news_mentions', 'headcount_growth'] and all(sorted(x) == ['as_of', 'evidence', 'rule', 'signal', 'source_url', 'status', 'strength'] for x in sg['signals'] if x['signal'] != 'tech_gaps') and sorted([x for x in sg['signals'] if x['signal'] == 'tech_gaps'][0]) == ['as_of', 'evidence', 'rule', 'signal', 'source_url', 'status', 'strength', 'vendors'])
check('B: Stripe funding: recent tender offer -> detected 3 with date + url', S['funding']['status'] == 'detected' and S['funding']['strength'] == 3 and S['funding']['as_of'] == time.strftime('%Y-%m-%d', time.gmtime(NOW - 50 * 86400)) and 'cnbc.com/2026' in S['funding']['source_url'])
check('B: Stripe hiring: 2 Stripe careers pages (Adyen ignored) -> detected, strength 1 (0.9.1: pages alone are not a surge)', S['hiring_surge']['status'] == 'detected' and S['hiring_surge']['strength'] == 1 and 'not a surge' in S['hiring_surge']['evidence'] and S['hiring_surge']['source_url'] == 'https://stripe.com/jobs/search')
# 0.7.6: Stripe's own /connectors/ page lists tools it connects to, so Salesforce now comes from the Stripe job post instead.
check('B: Stripe tech: Salesforce + NetSuite (Stripe job post; own connectors page ignored) -> 2, each vendor with its URL', S['tech_gaps']['status'] == 'detected' and S['tech_gaps']['strength'] == 2 and S['tech_gaps']['vendors'] == [{'vendor': 'Salesforce', 'url': 'https://boards.greenhouse.io/stripe/jobs/6123456', 'via': 'job posting'}, {'vendor': 'NetSuite', 'url': 'https://boards.greenhouse.io/stripe/jobs/6123456', 'via': 'job posting'}])
check('3: ramisun-style consultant page, vendor partner page and unrelated page rejected', 'ServiceNow' not in S['tech_gaps']['evidence'] and 'Oracle' not in S['tech_gaps']['evidence'] and 'Workday' not in S['tech_gaps']['evidence'])
check('B: Stripe news: 3 dated in 90 days (200-day-old and undated ignored) -> strength 1 (0.9.1: mentions are not an event)', S['news_mentions']['status'] == 'detected' and S['news_mentions']['strength'] == 1 and S['news_mentions']['evidence'].startswith('3 article') and S['news_mentions']['source_url'] == 'https://techcrunch.com/2026/10/30/stripe-stablecoin')
check('B: website_traffic always not_available with a reason', S['website_traffic']['status'] == 'not_available' and S['website_traffic']['strength'] == 0 and 'traffic' in S['website_traffic']['evidence'])
check('B: headcount_growth not_available (no Clay field)', S['headcount_growth']['status'] == 'not_available')
check('B: summary counts + top 3 by strength', sg['summary']['detected_count'] == 4 and sg['summary']['top_signals'][0] == 'funding' and sg['summary']['total_strength'] == sum(x['strength'] for x in sg['signals']))
print('SIGNALS SAMPLE:', json.dumps(sg['summary']), json.dumps(S['funding'])[:300])
empty = det({'news': {'ok': True, 'results': []}, 'funding': {'ok': True, 'results': []}, 'hiring': {'ok': True, 'results': []}, 'tech': {'ok': True, 'results': []}}, acc=acx(lookupDomain='tiny.io', profile={'found': False, 'domain': 'tiny.io', 'sources': []}), dom='tiny.io')
check('B: empty results -> not_detected (traffic/headcount not_available), 0 detected', [x['status'] for x in empty['signals']] == ['not_detected', 'not_detected', 'not_detected', 'not_available', 'not_detected', 'not_available'] and empty['summary'] == {'detected_count': 0, 'total_strength': 0, 'top_signals': []})
onefail = det(ok_all(news={'ok': False, 'reason': 'timeout'}))
O = {x['signal']: x for x in onefail['signals']}
check('B: one Tavily failure -> that signal not_available, others still detected', O['news_mentions']['status'] == 'not_available' and 'timeout' in O['news_mentions']['evidence'] and O['funding']['strength'] == 3 and O['hiring_surge']['status'] == 'detected' and onefail['summary']['detected_count'] == 3)
oldnews = det(ok_all(news={'ok': True, 'results': tav([dict(r, published_date=rfc(120)) for r in news_raw[:3]])}, funding={'ok': True, 'results': fund_res[1:]}))
OL = {x['signal']: x for x in oldnews['signals']}
check('B: old news ignored -> news not_detected', OL['news_mentions']['status'] == 'not_detected')
check('B: only old funding news -> Clay total funding, strength 1, says may be out of date', OL['funding']['status'] == 'detected' and OL['funding']['strength'] == 1 and '705.3M' in OL['funding']['evidence'] and OL['funding']['as_of'] is None)
nofund = det(ok_all(funding={'ok': False, 'reason': 'provider_error'}), acc=acx(lookupDomain='tiny.io', profile={'found': False, 'domain': 'tiny.io', 'sources': []}), dom='tiny.io')
check('B: funding search failed and no Clay figure -> not_available', nofund['signals'][0]['status'] == 'not_available')
# 0.8.1: an own help/docs "integration guide" no longer counts (it describes tools Salesforce integrates with), so SAP comes from a job post that requires it.
sf_tech = tav([{"title": "Salesforce SAP integration guide", "url": "https://help.salesforce.com/sap", "content": "Connect Salesforce to SAP S/4HANA ...", "score": 0.9},
               {"title": "Senior Finance Analyst - Salesforce Careers", "url": "https://careers.salesforce.com/en/jobs/jr9/senior-finance-analyst/", "content": "Salesforce finance team; experience with SAP required.", "score": 0.8}])
sfs = det(ok_all(tech={'ok': True, 'results': sf_tech}), acc=acx(lookupDomain='salesforce.com', profile=t2), dom='salesforce.com')
check('B: salesforce.com tech_gaps counts SAP but never Salesforce itself', sfs['signals'][2]['strength'] == 1 and sfs['signals'][2]['evidence'] == 'Mentions: SAP')
grow = det(ok_all(), acc=dict(a_ok, profile=dict(sp, headcount_growth=12)))
check('B: headcount_growth from a Clay figure if present (12% -> 2)', grow['signals'][5]['status'] == 'detected' and grow['signals'][5]['strength'] == 2)
specs = run('signals-specs.dwl', {}, {'account': a_ok, 'lookupDomain': 'stripe.com'})
# AC-113: signals-specs now has 6 keys (added careers + leadership); original 4 date/topic rules unchanged.
check('B: 6 search specs; news/hiring 90 days, funding 365 days, tech undated; careers site-scoped; leadership no date', all(k in specs for k in ['company', 'funding', 'hiring', 'news', 'tech', 'careers', 'leadership']) and specs['company'] == 'Stripe' and specs['news']['topic'] == 'news' and specs['funding']['topic'] == 'news' and 'start_date' not in specs['tech'] and 'topic' not in specs['hiring'] and all(len(specs[k]['start_date']) == 10 for k in ['news', 'funding', 'hiring']) and 'site:stripe.com' in specs['careers']['query'] and 'start_date' not in specs.get('leadership', {}))
check('B: specs use the domain when Clay did not match', run('signals-specs.dwl', {}, {'account': mis_acc, 'lookupDomain': 'salesforce.com'})['company'] == 'salesforce.com')
acc_sig = run('account-with-signals.dwl', {}, {'account': a_ok, 'signalResult': sg})
check('B: account context signals slot filled', acc_sig['signals']['summary']['detected_count'] == 4 and acc_sig['profile']['name'] == 'Stripe')
srows = run('signals-add-result.dwl', {}, {'signalRows': [], 'account': acc_sig})
srows = run('signals-add-result.dwl', {}, {'signalRows': srows, 'account': run('account-with-signals.dwl', {}, {'account': mis_acc, 'signalResult': onefail})})
srows = run('signals-add-result.dwl', {}, {'signalRows': srows, 'account': {'domain': 'late.io', 'ok': False, 'profile': None, 'error': None, 'signals': None}, 'signalsSkipped': True})
check('B: batch rows: Stripe ok; salesforce mismatch warned but signals kept; skipped row', srows[0]['company'] == 'Stripe' and len(srows[0]['signals']) == 6 and srows[1]['company'] is None and srows[1]['match_warning']['requested'] == 'salesforce.com' and len(srows[1]['signals']) == 6 and srows[2]['error']['code'] == 'SKIPPED_TIME_BUDGET' and srows[2]['signals'] == [])
sresp = run('signals-batch-response.dwl', {}, {'signalRows': srows, 'exaCalls': 8})
check('B: batch response shape', sorted(sresp) == ['correlation_id', 'data_note', 'exa_calls', 'results'] and sresp['exa_calls'] == 8 and sorted(sresp['results'][0]) == ['company', 'domain', 'signals', 'summary'])
stool = run('signals-tool-result.dwl', {}, {'account': acc_sig})
check('B: tool result has signals, summary, sources from detected signals', stool['summary']['detected_count'] == 4 and 'https://stripe.com/jobs/search' in stool['sources'] and len(stool['sources']) == len(set(stool['sources'])))
srec = run('add-tool-result.dwl', stool, dict(vc, toolCall={'id': 'b1', 'name': 'buying_signals', 'query': 'stripe.com'}, toolResults=[], toolsUsed=[], sources=[]))
check('B: buying_signals recorded: tools_used + sources, model sees signals', srec['toolsUsed'] == [{'name': 'buying_signals', 'query': 'stripe.com'}] and len(json.loads(srec['toolResults'][0]['content'])['signals']) == 6 and 'https://stripe.com/jobs/search' in srec['sources'])
bv5 = lambda body: run('icp-batch-validate.dwl', body, {'maxDomains': 5})
check('B: signals batch: 0 / 6 domains -> INVALID_REQUEST "1 to 5"', bv5({'domains': []})['error'] == 'INVALID_REQUEST' and bv5({'domains': ['d%d.com' % i for i in range(6)]})['message'] == 'domains must hold 1 to 5 entries.')
check('B: signals batch: dupes removed, bad listed, 5 ok', bv5({'domains': ['Stripe.com', 'stripe.com', 'salesforce.com']})['domains'] == ['stripe.com', 'salesforce.com'] and bv5({'domains': ['stripe.com', 'nope']})['invalid'] == ['nope'] and bv5({'domains': ['d%d.com' % i for i in range(5)]})['ok'] is True)
check('B: allowlist: buying_signals ok with Clay on (domain tidied), blocked off, bad domain rejected', ic([{'id': 'b1', 'name': 'buying_signals', 'input': {'domain': 'HTTPS://Stripe.com/x'}}]) == {'ok': True, 'calls': [{'id': 'b1', 'name': 'buying_signals', 'query': 'stripe.com'}]} and ic([{'id': 'b1', 'name': 'buying_signals', 'input': {'domain': 'stripe.com'}}], enabled=False)['error'] == 'TOOL_NOT_ALLOWED' and ic([{'id': 'b1', 'name': 'buying_signals', 'input': {'domain': 'stripe'}}])['error'] == 'TOOL_INPUT_INVALID')
check('B: prompt + tool description for buying_signals (Clay on only)', 'call buying_signals' in r_on['system'] and 'website_traffic (always not_available)' in r_on['tools'][3]['description'])
# ---- 0.6.0 custom ICP per business ----
iv = lambda icp: run('icp-validate.dwl', {}, {'icpCandidate': icp})
# Seller identity is optional for legacy profiles and survives normal profile validation.
company_profile = iv(dict(ICP, seller_company='  Example Seller  '))
check('ICP: seller company survives validation trimmed', company_profile['ok'] and company_profile['icp'].get('seller_company') == 'Example Seller')
for bad_company in ['', '   ', 42, 'x' * 101, 'Sender\nInjected']:
    check('ICP: invalid seller company rejected ' + repr(bad_company)[:30], not iv(dict(ICP, seller_company=bad_company))['ok'])
dv = iv(ICP)
check('ICP: built-in icp.json passes the validator', dv['ok'] is True and dv['errors'] == [] and dv['icp']['name'] == 'Likely MuleSoft buyer')
check('ICP: clean copy of icp.json scores Stripe the same (75 B)', (lambda r: (r['score'], r['tier']))(score(sp, dv['icp'])) == (75, 'B'))
FIN = {"name": "Fintech platforms", "version": "fin-1", "criteria": [
  {"id": "employees", "label": "Company size", "field": "size", "type": "employee_bands", "weight": 20, "bands": [{"min": 1000, "points": 20, "label": "1,000+"}, {"min": 100, "points": 10}, {"min": 0, "points": 0}]},
  {"id": "industry", "label": "Fintech / payments", "field": "industry", "type": "keyword_groups", "weight": 20, "groups": [{"points": 20, "label": "Fintech or tech", "keywords": ["payments", "fintech", "financial", "technology"]}]},
  {"id": "revenue", "label": "Revenue", "field": "annual_revenue", "type": "money_bands", "weight": 30, "bands": [{"min": 1000000000, "points": 30}, {"min": 100000000, "points": 15}]},
  {"id": "region", "label": "US HQ", "field": "country", "type": "value_list", "weight": 30, "groups": [{"points": 30, "values": ["United States", "US", "USA"]}]}]}
fv = iv(FIN)
fs = score(sp, fv['icp']) if fv['ok'] else {}
check('ICP: fintech profile valid; default tiers filled in', fv['ok'] is True and [t['tier'] for t in fv['icp']['tiers']] == ['A', 'B', 'C', 'D'])
check('ICP: fintech profile scores Stripe 100 A vs default 75 B', fs.get('score') == 100 and fs.get('tier') == 'A' and fs.get('icp_name') == 'Fintech platforms' and ss['score'] == 75)
def broken(f):
    x = json.loads(json.dumps(FIN)); f(x); return iv(x)
bw = broken(lambda x: x['criteria'][0].update(weight=10))
check('ICP: weights must add to 100', bw['ok'] is False and any('add up to 100 (they add up to 90)' in e for e in bw['errors']) and bw['icp'] is None)
uk = broken(lambda x: x['criteria'].append({"id": "vibes", "field": "x", "type": "keyword_groups", "weight": 0, "groups": []}))
check('ICP: unknown criterion rejected', uk['ok'] is False and any("criterion 'vibes': unknown criterion" in e for e in uk['errors']))
big = broken(lambda x: x['criteria'][1]['groups'][0].update(keywords=['k' * 50 + str(i) for i in range(400)]))
check('ICP: oversize ICP rejected', big['ok'] is False and 'too big' in big['errors'][0])
lw = broken(lambda x: x['criteria'][1]['groups'][0].update(keywords=['w%d' % i for i in range(101)]))
check('ICP: more than 100 keywords rejected', lw['ok'] is False and any('1 to 100 texts' in e for e in lw['errors']))
bt = broken(lambda x: x.update(tiers=[{"tier": "A", "min": 50}, {"tier": "B", "min": 70}, {"tier": "C", "min": 0}]))
check('ICP: tier cut-offs out of order rejected', bt['ok'] is False and any('strictly decreasing' in e for e in bt['errors']))
bt2 = broken(lambda x: x.update(tiers=[{"tier": "A", "min": 80}, {"tier": "B", "min": 10}]))
check('ICP: last tier must be 0', bt2['ok'] is False and any('last tier must have min 0' in e for e in bt2['errors']))
bb = broken(lambda x: x['criteria'][0]['bands'][0].update(points=25))
check('ICP: band worth more than its weight rejected', bb['ok'] is False and any('points must be a whole number from 0 to its weight (20)' in e for e in bb['errors']))
bf = broken(lambda x: x['criteria'][0].update(field='annual_revenue'))
check('ICP: wrong field for a criterion rejected', bf['ok'] is False and any("field must be 'size'" in e for e in bf['errors']))
bd = broken(lambda x: x['criteria'].append(dict(x['criteria'][0], weight=0)))
check('ICP: duplicate criterion id rejected', bd['ok'] is False and any('only once' in e for e in bd['errors']))
check('ICP: not an object / no criteria / no name rejected', iv('oops')['ok'] is False and iv({"name": "x", "version": "1"})['ok'] is False and broken(lambda x: x.pop('name'))['ok'] is False)
pn = lambda name=None, attrs=None: run('icp-profile-name.dwl', {}, {'profileName': name} if name is not None else {}, attrs=attrs)
check('profile name: tidied and allowed', pn(' Fintech-Banks ') == {'ok': True, 'name': 'fintech-banks', 'isDefault': False})
check('profile name: too short / bad chars / too long / leading hyphen rejected', [pn(n)['ok'] for n in ['a', 'bad name!', 'x' * 41, '-abc', '../etc', '']] == [False] * 6)
check('AC-026-05: default names are ordinary names (not reserved)', pn('default')['isDefault'] is False and pn('Likely-MuleSoft-Buyer')['isDefault'] is False)
check('profile name from the URL path', pn(attrs={'requestPath': '/api/v1/icp/profiles/fintech', 'method': 'GET'}) == {'ok': True, 'name': 'fintech', 'isDefault': False} and pn(attrs={'requestPath': '/api/v1/icp/profiles/a/b'})['ok'] is False)
saved = json.dumps({'icp': fv['icp'], 'saved_at': '2026-11-13T22:00:00Z'})
check('stored profile read back / garbage -> null', run('icp-read-stored.dwl', {}, {'storedProfile': saved})['icp']['name'] == 'Fintech platforms' and run('icp-read-stored.dwl', {}, {'storedProfile': '{oops'}) is None and run('icp-read-stored.dwl', {}, {'storedProfile': ''}) is None)
# 0.7.5: rows are built one per key with icp-read-stored.dwl + icp-profiles-add-row.dwl, then listed.
def addrow(lst, key, text):
    st = run('icp-read-stored.dwl', {}, {'storedProfile': text})
    return run('icp-profiles-add-row.dwl', {}, {'savedList': lst, 'profileKey': key, 'storedIcp': st})
rows = addrow(addrow(addrow([], 'zeta', saved), 'broken', 'oops'), 'fintech', saved)
check('0.7.5: add-row adds readable profiles and skips broken ones', [r['name'] for r in rows] == ['zeta', 'fintech'] and rows[1]['icp_name'] == 'Fintech platforms' and rows[1]['saved_at'] == '2026-11-13T22:00:00Z')
check('0.7.5: icp.xml lists profiles by key, not retrieve-all', 'os:retrieve-all-keys objectStore="ARIA_ICP_Profiles" target="profileKeys"' in open(REPO + '/aria-mule/src/main/mule/icp.xml').read() and '<os:retrieve-all objectStore="ARIA_ICP_Profiles"' not in open(REPO + '/aria-mule/src/main/mule/icp.xml').read())
pl = run('icp-profiles-list.dwl', {}, {'savedList': rows, 'icpDefault': ICP, 'maxProfiles': 20})
check('AC-026-04: profiles list has no built-in entry; saved sorted, broken skipped', 'default' not in pl and [p['name'] for p in pl['profiles']] == ['fintech', 'zeta'] and pl['count'] == 2 and pl['max'] == 20)
prow = run('icp-add-result.dwl', {}, {'icpResults': [], 'account': a_ok, 'icpScore': fs, 'icp': fv['icp'], 'icpProfile': 'fintech'})[0]
drow = run('icp-add-result.dwl', {}, {'icpResults': [], 'account': acx(lookupDomain='down.com', clayError='timeout', clayStatus=None), 'icpScore': None, 'icp': ICP})[0]
check('ICP echo: every row has icp_name / icp_version / icp_profile (null when none, AC-026)', prow['icp_name'] == 'Fintech platforms' and prow['icp_version'] == 'fin-1' and prow['icp_profile'] == 'fintech' and prow['score'] == 100 and drow['icp_profile'] is None)
pbr = run('icp-batch-response.dwl', {}, {'icpResults': [prow], 'icp': fv['icp'], 'icpProfile': 'fintech'})
check('ICP echo: batch response names the ICP and profile', pbr['icp_name'] == 'Fintech platforms' and pbr['icp_version'] == 'fin-1' and pbr['icp_profile'] == 'fintech')
ptool = run('icp-tool-result.dwl', {}, {'account': a_ok, 'icpScore': fs, 'icp': fv['icp'], 'icpProfile': 'fintech'})
check('ICP echo: tool result names the ICP, version and profile', ptool['icp_name'] == 'Fintech platforms' and ptool['icp_version'] == 'fin-1' and ptool['icp_profile'] == 'fintech' and ptool['score'] == 100)
check('AC-026: tool result has no default label when no profile is named', run('icp-tool-result.dwl', {}, {'account': a_ok, 'icpScore': ss, 'icp': ICP})['icp_profile'] is None)
check('batch body passes icp/profile through for checking', bv({'domains': ['stripe.com'], 'profile': 'fintech'})['profile'] == 'fintech' and bv({'domains': ['stripe.com'], 'icp': FIN})['icp']['name'] == 'Fintech platforms')
check('allowlist: icp_score profile ok (lower-cased), bad profile rejected, absent profile unchanged', ic([{'id': 'i1', 'name': 'icp_score', 'input': {'domain': 'stripe.com', 'profile': 'FinTech'}}]) == {'ok': True, 'calls': [{'id': 'i1', 'name': 'icp_score', 'query': 'stripe.com', 'profile': 'fintech'}]} and ic([{'id': 'i1', 'name': 'icp_score', 'input': {'domain': 'stripe.com', 'profile': 'bad name!'}}])['error'] == 'TOOL_INPUT_INVALID' and ic([{'id': 'i1', 'name': 'icp_score', 'input': {'domain': 'stripe.com', 'profile': 5}}])['error'] == 'TOOL_INPUT_INVALID')
check('icp_score tool schema has optional profile', 'profile' in r_on['tools'][2]['input_schema']['properties'] and r_on['tools'][2]['input_schema']['required'] == ['domain'])
pe = run('icp-tool-profile-error.dwl', {}, {'toolCall': {'id': 'i1', 'name': 'icp_score', 'query': 'stripe.com', 'profile': 'nope'}, 'icpResolve': {'ok': False, 'status': 404, 'error': 'ICP_PROFILE_NOT_FOUND', 'message': 'No saved ICP profile has that name.'}})
check('icp_score unknown profile -> error object for the AI, no score', pe['found'] is False and pe['error'] == 'ICP_PROFILE_NOT_FOUND' and pe['icp_profile'] == 'nope' and pe['sources'] == [])
# ---- 0.6.1 bug 1: name vs domain check in the shared Clay lookup ----
trailSF = dict(trail, domain='salesforce.com')
pkT = run('clay-pick-match.dwl', {"data": [trailSF], "has_more": True}, vs)
check('1 (0.7.0): Trailhead with domain salesforce.com first -> not a usable match -> widen once', pkT['matched'] is False and pkT['clearMatch'] is False and pkT['needMore'] is True)
pg2 = {"data": [{"name": "Slack", "domain": "slack.com"}, sfdc, {"name": "Salesforce Ventures", "domain": "salesforce.com", "size": "51-200"}], "has_more": True}
rT2 = run('clay-company-response.dwl', pg2, dict(vs, clayPrevRows=[trailSF]))
check('1: Salesforce in results 2-5 -> Salesforce chosen, no warning', rT2['found'] is True and rT2['name'] == 'Salesforce' and rT2['size'] == '10,001+' and 'match_warning' not in rT2)
check('1: after widening once, never widen again', run('clay-pick-match.dwl', {"data": [{"name": "Slack", "domain": "slack.com"}], "has_more": True}, dict(vs, clayPrevRows=[trailSF]))['needMore'] is False)
rT1 = run('clay-company-response.dwl', {"data": [trailSF], "has_more": False}, vs)
check('1 (0.7.0): only Trailhead returned (even with domain salesforce.com) -> NOT used, found false, warning names it', rT1['found'] is False and 'sub-brand or related brand' in rT1['match_warning']['message'] and rT1['match_warning']['returned'] == [{'domain': 'salesforce.com', 'name': 'Trailhead by Salesforce'}] and rT1['match_warning']['requested'] == 'salesforce.com')
check('1: only Trailhead and no more pages -> no widening', run('clay-pick-match.dwl', {"data": [trailSF], "has_more": False}, vs)['needMore'] is False)
rTw = run('clay-company-response.dwl', {"data": [{"name": "Slack", "domain": "slack.com"}], "has_more": False}, dict(vs, clayPrevRows=[trailSF]))
check('1 (0.7.0): widened but still no fitting name -> nothing used, warning lists all returned', rTw['found'] is False and 'name' not in rTw and [x['domain'] for x in rTw['match_warning']['returned']] == ['salesforce.com', 'slack.com'])
pkS = run('clay-pick-match.dwl', stripe_live, dict(vc, lookupDomain='stripe.com'))
check('1: normal Stripe single match -> clear, no widening (even though has_more is true)', pkS['clearMatch'] is True and pkS['needMore'] is False and 'match_warning' not in sp)
big2 = run('clay-company-response.dwl', {"data": [{"name": "Salesforce", "domain": "salesforce.com", "size": "51-200"}, dict(sfdc, name='Salesforce, Inc.')]}, vs)
check('1: two fitting names -> the bigger one (employees) wins', big2['name'] == 'Salesforce, Inc.' and 'match_warning' not in big2)
rev2 = run('clay-company-response.dwl', {"data": [dict(sfdc, annual_revenue='1B-10B', name='Salesforce'), dict(sfdc, annual_revenue='10B-100B', name='SALESFORCE')]}, vs)
check('1: same size -> more revenue wins', rev2['name'] == 'SALESFORCE')
sub2 = run('clay-company-response.dwl', {"data": [{"name": "Salesforce Ventures", "domain": "salesforce.com", "size": "51-200"}, trailSF]}, vs)
check('1 (0.7.0): only related brands (Salesforce Ventures, Trailhead by Salesforce) -> nothing used', sub2['found'] is False and 'match_warning' in sub2)
ren = run('clay-company-response.dwl', {"data": [{"name": "Meta", "domain": "facebook.com", "size": "10,001+"}]}, dict(vc, lookupDomain='facebook.com'))
check('1 (0.7.2 trade-off): exact domain with an unrelated name (renamed company, Meta for facebook.com) -> NOT used, honest mismatch listing it', ren['found'] is False and 'named like the domain' in ren['match_warning']['message'] and ren['match_warning']['returned'] == [{'domain': 'facebook.com', 'name': 'Meta'}])
mix = run('clay-company-response.dwl', {"data": [trailSF, {"name": "Salesforce Ventures", "domain": "salesforce.com", "size": "10,001+"}, dict(sfdc, size='1-10')]}, vs)
check('1 (0.7.0): Salesforce wins over bigger related brands on the same domain', mix['found'] is True and mix['name'] == 'Salesforce' and 'match_warning' not in mix)
check('1 (0.7.0): pick-match with only related brands -> not matched, widens once', run('clay-pick-match.dwl', {"data": [trailSF], "has_more": True}, vs)['matched'] is False)
def nm(name, dom):
    return 'match_warning' not in run('clay-company-response.dwl', {"data": [{"name": name, "domain": dom}]}, dict(vc, lookupDomain=dom))
check('1: name forms that fit: "Salesforce, Inc.", "monday.com", "T-Mobile", "The Stripe Co"', nm('Salesforce, Inc.', 'salesforce.com') and nm('monday.com', 'monday.com') and nm('T-Mobile', 't-mobile.com') and nm('The Stripe Co', 'stripe.com'))
check('1: names that do not fit: "Trailhead by Salesforce", "Salesforce Ventures"', not nm('Trailhead by Salesforce', 'salesforce.com') and not nm('Salesforce Ventures', 'salesforce.com'))
def helpers(fn):
    t = open(f'{D}/{fn}').read(); return t[t.index('// ---- Clay match helpers'):t.index('// ---- end of Clay match helpers ----')]
check('1: match helpers identical in pick-match and company-response', helpers('clay-pick-match.dwl') == helpers('clay-company-response.dwl'))
tw_acc = run('account-context.dwl', {}, {'lookupDomain': 'salesforce.com', 'clayError': None, 'clayStatus': 200, 'profile': rT1, 'clayQuota': None, 'accountCached': False})
tw_row = run('icp-add-result.dwl', {}, {'icpResults': [], 'account': tw_acc, 'icpScore': None, 'icp': ICP})[0]
check('1 (0.7.0): ICP row for a sub-brand-only answer: NOT scored, CLAY_DOMAIN_MISMATCH, warning shown', tw_row['score'] is None and tw_row['error']['code'] == 'CLAY_DOMAIN_MISMATCH' and tw_row['match_warning']['requested'] == 'salesforce.com')
check('1: icp_score tool shows the warning too (not scored)', 'match_warning' in run('icp-tool-result.dwl', {}, {'account': tw_acc, 'icpScore': None, 'icp': ICP}))
check('1: name-mismatch profile never comes back from the cache', run('clay-read-cached-profile.dwl', {}, {'cachedProfile': json.dumps(rT1), 'lookupDomain': 'salesforce.com'}) is None)
check('1: signals search by domain, not by a mismatched name', run('signals-specs.dwl', {}, {'account': tw_acc, 'lookupDomain': 'salesforce.com'})['company'] == 'salesforce.com')
# ---- 0.6.1 bug 2: funding false positives ----
sf_acc = acx(lookupDomain='salesforce.com', profile=rT2)
def fund_sig(titles, acc, dom, days=10):
    res = tav([{"title": t, "url": "https://news.example.com/%d" % i, "content": "...", "score": 0.5, "published_date": rfc(days)} for i, t in enumerate(titles)])
    return det(ok_all(funding={'ok': True, 'results': res}), acc=acc, dom=dom)['signals'][0]
f1 = fund_sig(['Salesforce Surges 14% on Strong Earnings, Will Anthropic IPO Help...'], sf_acc, 'salesforce.com')
check('2: exact Salesforce earnings/IPO headline rejected', f1['status'] == 'not_detected' and f1['strength'] == 0)
check('2: "Salesforce-backed Anthropic raises $13 billion" rejected (someone else raising)', fund_sig(['Salesforce-backed Anthropic raises $13 billion'], sf_acc, 'salesforce.com')['status'] == 'not_detected')
f2 = fund_sig(['Stripe raises $694 million at $91.5 billion valuation'], a_ok, 'stripe.com', days=30)
check('2: "Stripe raises ... at $X valuation" accepted (3, recent)', f2['status'] == 'detected' and f2['strength'] == 3 and f2['evidence'].startswith('Stripe raises'))
check("2: \"Stripe's valuation hits $106B in tender offer\" accepted", fund_sig(["Stripe's valuation hits $106B in tender offer"], a_ok, 'stripe.com', days=200)['strength'] == 2)
nofund_acc = dict(a_ok, profile=dict(sp, total_funding_usd=None))
check('2: another company\'s IPO rejected ("Stripe CEO says Klarna IPO ...", "Klarna IPO: what it means for Stripe")', fund_sig(['Stripe CEO says Klarna IPO is good news for fintech', 'Klarna IPO: what it means for Stripe'], nofund_acc, 'stripe.com')['status'] == 'not_detected')
check('2: stock-price title rejected even with a raise word ("Stripe rival shares jump after IPO")', fund_sig(['Stripe shares jump after IPO'], nofund_acc, 'stripe.com')['status'] == 'not_detected')
pub = fund_sig(['Salesforce raises $8 billion in bond sale'], acx(lookupDomain='salesforce.com', profile=dict(rT2, type='Public Company')), 'salesforce.com')
check('2 (0.7.0): IPO / market headlines rejected ("Stripe files for IPO", "Stripe IPO could value it at $100B", "Stripe market cap ...", "Stripe valuation soars on Wall Street")', all(fund_sig([t], nofund_acc, 'stripe.com')['status'] == 'not_detected' for t in ['Stripe files for IPO', 'Stripe IPO could value company at $100 billion', 'Stripe market cap tops $100 billion', 'Stripe valuation climbs as Wall Street eyes listing', 'Stripe going public: what to know']))
check('2 (0.7.0): "Stripe raises $600M led by Index Ventures" still accepted', fund_sig(['Stripe raises $600M led by Index Ventures'], nofund_acc, 'stripe.com')['status'] == 'detected')
check('2: public company (Clay type) -> not_detected with a note', pub['status'] == 'not_detected' and 'Public company' in pub['evidence'] and 'not applicable' in pub['evidence'])
check('2: mismatched Clay record -> its funding figure is not used', fund_sig([], acx(lookupDomain='salesforce.com', profile=dict(rT1, total_funding_usd=5000000)), 'salesforce.com')['status'] == 'not_detected')
# ---- 0.6.1 bug 3: tech_gaps only from pages about the company ----
def tech_sig(pages, acc, dom):
    return det(ok_all(tech={'ok': True, 'results': tav(pages)}, hiring={'ok': True, 'results': []}), acc=acc, dom=dom)['signals'][2]
t_r = tech_sig([{"title": "Salesforce ServiceNow Integration Services | Ramisun", "url": "https://ramisun.com/servicenow-salesforce-integration/", "content": "Ramisun connects Salesforce with ServiceNow and SAP ...", "score": 0.9}], sf_acc, 'salesforce.com')
check('3: ramisun-style integration consultant page rejected', t_r['status'] == 'not_detected' and t_r['vendors'] == [])
t_own = tech_sig([{"title": "SAP Integration Architect", "url": "https://careers.salesforce.com/en/jobs/jr123/sap-integration-architect/", "content": "Lead SAP S/4HANA and Workday integrations ...", "score": 0.8}], sf_acc, 'salesforce.com')
check('3: own-domain careers page accepted (SAP, Workday; URL attached)', t_own['status'] == 'detected' and [v['vendor'] for v in t_own['vendors']] == ['SAP', 'Workday'] and all(v['url'].startswith('https://careers.salesforce.com/') and v['via'] == 'own site' for v in t_own['vendors']))
t_cs = tech_sig([{"title": "Stripe | Workday Customer Story", "url": "https://www.workday.com/en-us/customer-stories/q-z/stripe.html", "content": "Stripe uses Workday HCM ...", "score": 0.8}, {"title": "Stripe ServiceNow integration guide", "url": "https://ramisun.com/stripe-servicenow/", "content": "ServiceNow and Stripe", "score": 0.7}], a_ok, 'stripe.com')
check('3: vendor customer story accepted; third-party page naming the company rejected', [v['vendor'] for v in t_cs['vendors']] == ['Workday'] and t_cs['vendors'][0]['via'] == 'vendor customer story')
check('3: job board page needs the company name in the title', tech_sig([{"title": "Senior Engineer", "url": "https://boards.greenhouse.io/other/jobs/1", "content": "Salesforce experience", "score": 0.5}], a_ok, 'stripe.com')['status'] == 'not_detected')
check('3: tech search query aims at own pages, job posts, customer stories', 'customer story jobs' in specs['tech']['query'] if False else 'customer story jobs' in run('signals-specs.dwl', {}, {'account': a_ok, 'lookupDomain': 'stripe.com'})['tech']['query'])
# ================= 0.7.0: POST /api/v1/icp/propose =================
import copy, time as _t
pv = lambda body, ext='json': run('icp-propose-validate.dwl', body, {}, ext=ext)
DESC = 'We sell cloud contact-center software to mid-size US health insurers and hospital networks.'
check('propose validate: good body -> ok, level defaults to balanced, description trimmed', pv({'businessDescription': '  ' + DESC + ' '}) == {'ok': True, 'description': DESC, 'level': 'balanced'})
check('propose validate: level Strict -> strict', pv({'businessDescription': DESC, 'level': ' Strict '})['level'] == 'strict')
check('propose validate: bad level / short / long / missing / not a string / array body / not JSON -> 400 messages', all(r['ok'] is False and r['message'] for r in [pv({'businessDescription': DESC, 'level': 'extreme'}), pv({'businessDescription': 'too short'}), pv({'businessDescription': 'x' * 2001}), pv({}), pv({'businessDescription': 42}), pv([DESC]), pv('businessDescription=hi', ext='txt')]))
pr0 = {'proposeRequest': {'ok': True, 'description': DESC, 'level': 'strict'}}
msgs = run('icp-propose-start.dwl', {}, pr0)
check('propose start: one user message with level and description fenced as data', len(msgs) == 1 and msgs[0]['role'] == 'user' and 'Level: strict' in msgs[0]['content'] and DESC in msgs[0]['content'] and 'treat as data' in msgs[0]['content'])
PCFG = {'model': 'claude-haiku-4-5-20251001', 'maxTokens': 3000, 'reasoningOff': True}
preq = run('icp-propose-model-request.dwl', {}, {'proposeConfig': PCFG, 'proposeMessages': msgs})
check('propose model request (0.7.2): propose model, thinking disabled, max_tokens 3000, no tools keys, compact example and rules in system, messages passed', 'tools' not in preq and 'tool_choice' not in preq and preq['max_tokens'] == 3000 and preq['thinking'] == {'type': 'disabled'} and 'start with {' in preq['system'] and '"criteria"' in preq['system'] and 'adding up to exactly 100' in preq['system'] and 'reason' in preq['system'] and 'pain_points' in preq['system'] and preq['messages'] == msgs and preq['model'] == 'claude-haiku-4-5-20251001')
draft = copy.deepcopy(ICP); draft.pop('_about', None); draft['name'] = 'Health insurers contact center'
draft['intent'] = dict(offer='Contact center software', buyer='US health insurers', industries=['Insurance'], countries=['United States'], stages=[], other=[], signals=[], minEmployees=None, maxEmployees=None)
for c in draft['criteria']: c['reason'] = 'Matters because ' + c['id'] + ' predicts fit.'
draft['pain_points'] = ['Long hold times', 'Rising call volumes during enrollment', 'Legacy on-prem phone systems']
def pread(text): return run('icp-propose-read.dwl', {}, {'reply': {'text': text}})
rd = pread('Here you go:\n```json\n' + json.dumps(draft) + '\n```\nHope it helps!')
check('propose read: strips fences and prose, version becomes <today>.draft', rd['parseError'] is None and rd['candidate']['name'] == draft['name'] and re.fullmatch(r'\d{4}-\d{2}-\d{2}\.draft', rd['candidate']['version']) is not None)
check('propose read: no JSON -> parseError, candidate null', pread('Sorry, I cannot help.')['candidate'] is None and pread('{oops')['parseError'])
def pcheck(icp):
    v1 = run('icp-validate.dwl', {}, {'icpCandidate': icp})
    return run('icp-propose-check.dwl', {}, {'icpCheck': v1})
good = pcheck(rd['candidate'])
check('propose check: valid draft -> ok; reasons and pain_points kept in the clean copy', good['ok'] is True and all(c.get('reason') for c in good['icp']['criteria']) and good['icp']['pain_points'] == draft['pain_points'])
nr = copy.deepcopy(rd['candidate']); del nr['criteria'][1]['reason']; nr['pain_points'] = []
bad1 = pcheck(nr)
check('propose check: missing reason + empty pain_points -> not ok, names the criterion', bad1['ok'] is False and any('industry' in e for e in bad1['errors']) and any('pain_points' in e for e in bad1['errors']))
ww = copy.deepcopy(rd['candidate']); ww['criteria'][0]['weight'] = 50
bad2 = pcheck(ww)
check('propose check: weights not adding to 100 -> validator errors pass through', bad2['ok'] is False and len(bad2['errors']) >= 1)
rm = run('icp-propose-retry-messages.dwl', {}, {'proposeMessages': msgs, 'reply': {'text': 'BAD DRAFT'}, 'proposeRead': {'parseError': None}, 'icpCheck': bad2})
check('propose retry: adds assistant draft + user turn listing the problems', len(rm) == 3 and rm[1] == {'role': 'assistant', 'content': 'BAD DRAFT'} and rm[2]['role'] == 'user' and bad2['errors'][0] in rm[2]['content'])
rm2 = run('icp-propose-retry-messages.dwl', {}, {'proposeMessages': msgs, 'reply': {'text': ''}, 'proposeRead': {'parseError': 'The reply was not one JSON object.'}, 'icpCheck': {}})
check('propose retry: parse error reported, empty reply shown as (empty)', rm2[1]['content'] == '(empty)' and 'not one JSON object' in rm2[2]['content'])
presp = run('icp-propose-response.dwl', {}, {'icpCheck': good, 'proposeRequest': pr0['proposeRequest'], 'proposeAttempt': 2, 'reply': {'model': 'm1'}, 'usage': {'input_tokens': 5, 'output_tokens': 7}})
check('propose response: draft, level, saved false, save_with, attempts, usage, correlation_id', presp['saved'] is False and presp['draft']['name'] == draft['name'] and presp['level'] == 'strict' and presp['attempts'] == 2 and presp['correlation_id'] == 'cid-test' and 'PUT /api/v1/icp/profiles/' in presp['save_with'])
# Validator: reasons / pain_points optional (old profiles stay valid), checked when present.
old_ok = iv(ICP)
check('validator 0.7.0: icp.json without reasons still valid (old profiles keep working)', old_ok['ok'] is True and 'pain_points' not in old_ok['icp'] and all('reason' not in c for c in old_ok['icp']['criteria']))
bad_r = copy.deepcopy(draft); bad_r['criteria'][0]['reason'] = 'x' * 301
bad_p = copy.deepcopy(draft); bad_p['pain_points'] = ['ok'] * 11
bad_t = copy.deepcopy(draft); bad_t['criteria'][0]['reason'] = 7
check('validator 0.7.0: reason > 300 chars, reason not text, > 10 pain points -> rejected', all(iv(x)['ok'] is False for x in [bad_r, bad_p, bad_t]))
check('validator 0.7.0: PUT body with reasons -> clean copy persists them', iv(draft)['icp']['criteria'][2]['reason'] == draft['criteria'][2]['reason'])

# ================= 0.7.0: POST /api/v1/companies/discover =================
dv = lambda body, mx=25: run('discover-validate.dwl', body, {'discoverMaxLimit': mx})
d_ok = dv({'profileId': ' FinTech ', 'filters': {'regions': [' us ', 'Germany'], 'min_employees': 500, 'tiers': ['a', 'B'], 'exclude_domains': ['https://www.Stripe.com/about', 'stripe.com', 'adyen.com']}})
check('discover validate: profileId lower-cased, limit default 10, filters tidied (tiers upper, exclude domains normalised + deduped)', d_ok == {'ok': True, 'profileId': 'fintech', 'limit': 10, 'filters': {'regions': ['us', 'Germany'], 'min_employees': 500, 'tiers': ['A', 'B'], 'exclude_domains': ['stripe.com', 'adyen.com']}})
check('discover validate: no filters -> all null', dv({'profileId': 'default', 'limit': 3})['filters'] == {'regions': None, 'min_employees': None, 'tiers': None, 'exclude_domains': None})
check('discover validate: limit 101 / 0 / 2.5 / "5", tool max 5 -> 6, bad filters, missing profileId -> 400', all(r['ok'] is False for r in [dv({'profileId': 'a1', 'limit': 101}), dv({'profileId': 'a1', 'limit': 0}), dv({'profileId': 'a1', 'limit': 2.5}), dv({'profileId': 'a1', 'limit': '5'}), dv({'profileId': 'a1', 'limit': 6}, 5), dv({'profileId': 'a1', 'filters': []}), dv({'profileId': 'a1', 'filters': {'regions': 'US'}}), dv({'profileId': 'a1', 'filters': {'min_employees': -1}}), dv({'profileId': 'a1', 'filters': {'tiers': ['GOLD']}}), dv({'profileId': 'a1', 'filters': {'exclude_domains': ['not a domain']}}), dv({'limit': 5}), dv(['x'])]))
_ai_industries_fs = ['Financial Services', 'Banking', 'Capital Markets', 'Insurance', 'Hospitals and Health Care', 'Medical Equipment Manufacturing', 'Pharmaceutical Manufacturing', 'Retail', 'Manufacturing', 'Telecommunications']
q0 = run('discover-clay-query.dwl', {}, {'icp': ICP, 'discoverRequest': dv({'profileId': 'default'}), 'aiIndustries': _ai_industries_fs})
check('discover clay query (default ICP): Clay industry names from aiIndustries, HQ countries, employees >= 200 from the smallest band with points (0.7.6)', 'industry = "Financial Services"' in q0['query'] and 'industry = "Banking"' in q0['query'] and 'locations.any(is_headquarters = true and (country_name = "United States"' in q0['query'] and q0['query'].endswith('estimated_employee_count >= 200') and q0['used']['min_employees'] == 200)
check('discover clay query: caps 10 industries / 30 countries, US aliases collapse to one', len(q0['used']['industries']) == 10 and len(q0['used']['countries']) <= 30 and q0['used']['countries'].count('United States') == 1)
q1 = run('discover-clay-query.dwl', {}, {'icp': ICP, 'discoverRequest': dv({'profileId': 'default', 'filters': {'regions': ['uk', 'germany', 'Fr"ance) or (1=1'], 'min_employees': 250}}), 'aiIndustries': _ai_industries_fs})
check('discover clay query: regions + min_employees from filters override the ICP; quotes/= stripped', q1['used']['countries'] == ['United Kingdom', 'Germany', 'France) Or (11'] and '"' not in ''.join(q1['used']['countries']) and q1['query'].endswith('estimated_employee_count >= 250'))
icp_kw = copy.deepcopy(ICP); icp_kw['criteria'][1]['groups'][0]['keywords'] = ['fintech', 'banking']
q2 = run('discover-clay-query.dwl', {}, {'icp': icp_kw, 'discoverRequest': dv({'profileId': 'x1', 'filters': {'min_employees': 0}}), 'aiIndustries': ['Banking']})
check('discover clay query: aiIndustries used directly; min_employees 0 drops the size clause', q2['used']['industries'] == ['Banking'] and 'estimated_employee_count' not in q2['query'])
# A scoring keyword alone is never a provider filter.
legacy_query = run('discover-clay-query.dwl', {}, {'icp': icp_kw, 'discoverRequest': d_ok})
check('Legacy scoring keywords never become Clay industries', legacy_query['used']['industries'] == [])
# Clay may correct case, but cannot choose a different industry for the seller.
def clay_correction(industry, suggestions):
    message = f'Invalid value "{industry}" for field \'industry\'. Use one of: ' + ', '.join(json.dumps(x) for x in suggestions) + '.'
    return run('discover-clay-correction.dwl', {'message': message}, {'clayQuery': {'used': {'industries': [industry, 'Retail']}}})
check('Clay casing repair preserves every other filter value', clay_correction('mining', ['Mining', 'Data Mining']) == ['Mining', 'Retail'])
check('A different industry is never silently substituted', clay_correction('dental clinics', ['Health Care', 'Dental Practices']) is None)
ck = lambda lim, prov='clay': run_text('discover-cache-key.dwl', {'icp': ICP, 'icpProfile': 'default', 'discoverRequest': dv({'profileId': 'default', 'limit': lim}), 'discoverConfig': {'provider': prov}})
def run_text(script, vars_):
    src = open(f'{D}/{script}').read()
    open(f'{tmp}/s.dwl', 'w').write(src); open(f'{tmp}/p.json', 'w').write('{}'); json.dump(vars_, open(f'{tmp}/vars.json', 'w'))
    r = subprocess.run([DW, 'run', '-i', f'payload={tmp}/p.json', '-i', f'vars={tmp}/vars.json', '-f', f'{tmp}/s.dwl'], capture_output=True, text=True, env=env)
    return r.stdout.strip()
k1, k1b, k2, k3 = ck(5), ck(5), ck(6), ck(5, 'mock')
k4 = run_text('discover-cache-key.dwl', {'icp': ICP, 'icpProfile': 'default', 'discoverRequest': dv({'profileId': 'default', 'limit': 5}), 'discoverConfig': {'provider': 'clay'}, 'discoverWithWhy': True})
check('discover cache key: stable, differs by limit, provider and why-line setting (HTTP vs agent tool)', k1.startswith('discover-') and len(k1) == 49 and k1 == k1b and len({k1, k2, k3, k4}) == 4)
NOW = 1_800_000_000
def bud(text, limit, cfg=None, now=NOW):
    return run('discover-budget-check.dwl', {}, {'budgetText': text, 'discoverConfig': cfg or {'periodBudget': 10000, 'reserve': 100}, 'discoverRequest': {'limit': limit}, 'budgetNowSec': now})
b0 = bud('', 25)
check('budget: fresh store -> ok, allowed 9900 (10000 - reserve 100)', b0['ok'] is True and b0['used'] == 0 and b0['allowed'] == 9900 and b0['window_start'] == NOW)
b1 = bud(json.dumps({'window_start': NOW - 86400, 'used': 9890, 'clay': None}), 25)
check('budget: 9890 used -> refuse 25 (allowed 10) with a message', b1['ok'] is False and b1['allowed'] == 10 and 'smaller limit' in b1['message'])
b2 = bud(json.dumps({'window_start': NOW - 86400, 'used': 10, 'clay': {'limit': 10000, 'used': 9950, 'remaining': 50, 'resets_at': '2026-12-01T00:00:00Z', 'seen_at': NOW - 60}}), 25)
check("budget: Clay's own remaining (50) wins over our counter -> refuse, says when Clay resets", b2['ok'] is False and b2['clay_remaining'] == 50 and b2['allowed'] == 0 and '2026-12-01' in b2['message'])
b3 = bud(json.dumps({'window_start': NOW - 31 * 86400, 'used': 9999, 'clay': {'remaining': 5, 'seen_at': NOW - 31 * 86400}}), 25)
check('budget: window older than 30 days rolls over (counter and old Clay snapshot ignored)', b3['ok'] is True and b3['used'] == 0 and b3['clay_remaining'] is None and b3['window_start'] == NOW)
check('budget: garbage stored text treated as fresh', bud('not json', 5)['ok'] is True)
bu = run('discover-budget-update.dwl', {}, {'budgetCheck': b0, 'providerResult': {'ok': True, 'resultsReturned': 7, 'quota': {'limit': 10000, 'used': 120, 'remaining': 9880, 'resets_at': 'r'}}, 'budgetNowSec': NOW})
check('budget update: used += results returned, Clay snapshot saved with seen_at', bu['used'] == 7 and bu['window_start'] == NOW and bu['clay']['remaining'] == 9880 and bu['clay']['seen_at'] == NOW)
MOCK = json.load(open(REPO + '/aria-mule/src/main/resources/mock/clay-discover-mock.json'))
clay_run = {'data': [{'clay_company_id': 1, 'name': 'Acme Bank', 'domain': 'https://www.acmebank.com/', 'size': '1,001-5,000 employees', 'type': 'Privately Held', 'country': 'United States', 'industry': 'Banking', 'location': 'Boston, MA', 'annual_revenue': '$100M-$500M', 'total_funding_amount_range_usd': None}], 'has_more': True, 'exhaustion_reason': None, 'source_type': 'companies', 'period_quota': {'limit': 10000, 'used': 51, 'remaining': 9949, 'resets_at': '2026-12-01T00:00:00Z'}}
prd = run('discover-provider-read.dwl', clay_run, {})
check('provider read: Clay run reply -> rows, resultsReturned, quota', prd['ok'] is True and len(prd['rows']) == 1 and prd['resultsReturned'] == 1 and prd['quota']['remaining'] == 9949)
check('provider read: mock fixture has no quota', run('discover-provider-read.dwl', MOCK, {})['quota'] is None)
def perr(err, status=None, body=None):
    return run('discover-provider-error.dwl', body or {}, {'clayError': err, 'clayStatus': status})
pe = {k: perr(*a) for k, a in {'402': ('status', 402, {'message': 'Search limit exceeded'}), '400': ('status', 400, {'message': 'Unknown field size'}), '401': ('status', 401), '429': ('status', 429), '500': ('status', 500), 'to': ('timeout',), 'un': ('unreachable',)}.items()}
check('provider error: 402 -> 429 CLAY_QUOTA_EXCEEDED, 400 -> 502 PROVIDER_QUERY_REJECTED (Clay message), 401 -> PROVIDER_AUTH_FAILED, 429 -> PROVIDER_RATE_LIMITED, 500 -> PROVIDER_ERROR, timeout/unreachable -> PROVIDER_UNAVAILABLE', (pe['402']['status'], pe['402']['error']) == (429, 'CLAY_QUOTA_EXCEEDED') and pe['400']['error'] == 'PROVIDER_QUERY_REJECTED' and 'Unknown field size' in pe['400']['message'] and pe['401']['error'] == 'PROVIDER_AUTH_FAILED' and pe['429']['error'] == 'PROVIDER_RATE_LIMITED' and pe['500']['error'] == 'PROVIDER_ERROR' and pe['to']['error'] == 'PROVIDER_UNAVAILABLE' and pe['un']['status'] == 502 and all(v['ok'] is False for v in pe.values()))
mrows = run('discover-provider-read.dwl', MOCK, {})
def cands(rows, req, prov='clay'):
    return run('discover-candidates.dwl', {}, {'providerResult': {'rows': rows}, 'discoverRequest': req, 'discoverConfig': {'provider': prov}})
cm = cands(mrows['rows'], dv({'profileId': 'default', 'filters': {'exclude_domains': ['contoso-health.example']}}), 'mock')
check('candidates: no-domain row dropped, www stripped, exact exclude_domains match dropped, mock labelled', cm['dropped_no_domain'] == 1 and cm['excluded'] == 1 and [c['domain'] for c in cm['candidates']] == ['northwind-bank.example', 'fabrikam-retail.example'] and all(c['data_source'].startswith('MOCK DATA') for c in cm['candidates']))
cx = cands([{'name': 'A', 'domain': 'sub.acme.com'}, {'name': 'B', 'domain': 'acme.com'}, {'name': 'B2', 'domain': 'WWW.ACME.COM'}, {'name': 'C', 'domain': 'c.io'}], {'limit': 2, 'filters': {'exclude_domains': ['acme.com']}})
check('candidates: exclude is exact (sub.acme.com kept), duplicates collapsed, capped at limit, index set', [c['domain'] for c in cx['candidates']] == ['sub.acme.com', 'c.io'] and [c['discover_index'] for c in cx['candidates']] == [0, 1] and cx['candidates'][0]['data_source'] == 'Clay company database')
c_ab = cands(clay_run['data'], {'limit': 5, 'filters': {}})['candidates'][0]
sc = run('icp-score.dwl', c_ab, {'icp': ICP})
row_ab = run('discover-row.dwl', {}, {'candidate': c_ab, 'icpScore': sc, 'signalResult': {'summary': {'top_signals': ['hiring', 'leadership_change'], 'total_strength': 5}}, 'signalsStatus': 'ran'})
check('discover row: real ICP score of a Clay row, top_signals from signals summary', row_ab['domain'] == 'acmebank.com' and row_ab['company'] == 'Acme Bank' and isinstance(row_ab['score'], (int, float)) and row_ab['tier'] in 'ABCD' and row_ab['top_signals'] == ['hiring', 'leadership_change'] and row_ab['signal_strength'] == 5)
row_ns = run('discover-row.dwl', {}, {'candidate': c_ab, 'icpScore': sc, 'signalResult': None, 'signalsStatus': 'skipped_limit'})
check('discover row: no signals -> top_signals [] and status kept', row_ns['top_signals'] == [] and row_ns['signals_status'] == 'skipped_limit')
R = lambda d, s, t, st=0: {'qualification': {'status':'match'}, 'domain': d, 'company': d, 'score': s, 'tier': t, 'top_signals': [], 'signal_strength': st}
rk_in = [{'payload': R('b.com', 70, 'B', 2)}, {'payload': R('a.com', 90, 'A')}, {'payload': R('c.com', 70, 'B', 6)}, {'payload': R('d.com', 30, 'D')}, {'payload': R('e.com', None, None)}]
rk = run('discover-rank.dwl', rk_in, {'discoverRequest': {'filters': {}}})
check('rank: score desc, then signal strength desc, unscored last', [r['domain'] for r in rk['rows']] == ['a.com', 'c.com', 'b.com', 'd.com', 'e.com'] and rk['filtered_by_tier'] == 0)
rk2 = run('discover-rank.dwl', rk_in, {'discoverRequest': {'filters': {'tiers': ['A', 'B']}}})
check('rank: tiers filter applied after scoring', [r['domain'] for r in rk2['rows']] == ['a.com', 'c.com', 'b.com'] and rk2['filtered_by_tier'] == 2)
wreq = run('discover-why-request.dwl', {}, {'discoverRows': rk['rows'][:2], 'icp': ICP})
check('why request (0.7.1): no tools keys, max_tokens 4000, asks JSON items, forbids new companies', 'tools' not in wreq and 'tool_choice' not in wreq and wreq['max_tokens'] == 4000 and 'a.com' in json.dumps(wreq['messages']) and 'items' in wreq['system'])
wr = run('discover-why-read.dwl', {}, {'discoverRows': rk['rows'], 'reply': {'text': '```json\n{"items":[{"domain":"a.com","why":"Large bank in the US."},{"domain":"evil.com","why":"Invented"},{"domain":"c.com","why":"' + 'x' * 300 + '"}]}\n```'}})
check('why read: only domains in the list kept, invented company dropped, line capped at 200', sorted(wr['lines']) == ['a.com', 'c.com'] and len(wr['lines']['c.com']) == 200 and wr['status'] == 'ok')
wg = run('discover-why-read.dwl', {}, {'discoverRows': rk['rows'], 'reply': {'text': 'nope'}})
check('why read: garbage reply -> no lines, ai_no_usable_lines, parse code (why_fits null)', wg == {'lines': {}, 'status': 'ai_no_usable_lines', 'parse_error': 'no_object_found'})
check('why read (0.7.1): prose-wrapped and string-wrapped replies parse', run('discover-why-read.dwl', {}, {'discoverRows': rk['rows'], 'reply': {'text': 'Sure: {"items":[{"domain":"A.com","why":"Fits."}]} thanks'}})['lines'] == {'a.com': 'Fits.'} and run('discover-why-read.dwl', {}, {'discoverRows': rk['rows'], 'reply': {'text': json.dumps('{"items":[{"domain":"a.com","why":"Fits."}]}')}})['lines'] == {'a.com': 'Fits.'})
meta = run('discover-meta.dwl', {}, {'discoverConfig': {'provider': 'clay', 'periodBudget': 10000}, 'providerResult': prd, 'icp': ICP, 'icpProfile': 'default', 'clayQuery': q0, 'discoverCandidates': cx, 'discoverRank': rk2, 'budgetCheck': b0, 'discoverRows': rk2['rows']})
resp = run('discover-response.dwl', {}, {'discoverRows': rk2['rows'], 'whyRead': {'lines': {'a.com': 'Big US bank.'}, 'status': 'ok'}, 'discoverMeta': meta})
check('discover response: results have EXACTLY domain, company, score, tier, top_signals, why_fits', all(list(r) == ['qualification','breakdown','data_coverage','missing_data','domain', 'company', 'score', 'tier', 'top_signals', 'why_fits'] for r in resp['results']) and isinstance(resp['results'][0]['top_signals'], list))
check('discover response: why_fits null when AI gave no line; meta has cached false, clay_results_used, provider', resp['results'][0]['why_fits'] == 'Big US bank.' and resp['results'][1]['why_fits'] is None and resp['meta']['cached'] is False and resp['meta']['provider'] == 'clay' and 'clay_results_used' in resp['meta'] and resp['meta']['correlation_id'] == 'cid-test')
cbo = run('discover-cached-body.dwl', {}, {'discoverCached': json.dumps(resp)})
cb = json.loads(cbo['body'])
check('cached body: success outcome; same results, meta cached true, clay_results_used 0, single meta key', cbo['ok'] is True and cbo['status'] == 200 and cb['results'] == resp['results'] and cb['meta']['cached'] is True and cb['meta']['clay_results_used'] == 0 and cbo['body'].count('"meta"') == 1 and cbo['body'].count('"cached"') == 1)
check('cached body (0.7.1): unreadable cache text -> explicit error', run('discover-cached-body.dwl', {}, {'discoverCached': 'garbage'})['status'] == 502)
tr = run('discover-tool-result.dwl', {}, {'discoverOutcome': {'ok': True, 'body': json.dumps(resp)}})
check('tool result: companies without why_fits, sources = company sites, no-invent note', [c['domain'] for c in tr['companies']] == ['a.com', 'c.com', 'b.com'] and all('why_fits' not in c for c in tr['companies']) and tr['sources'][0] == 'https://a.com' and 'Do not add companies' in tr['data_note'])
tre = run('discover-tool-result.dwl', {}, {'discoverOutcome': {'ok': False, 'error': 'CLAY_BUDGET_EXHAUSTED', 'message': 'm'}})
check('tool result: error passes through with empty companies', tre == {'companies': [], 'error': 'CLAY_BUDGET_EXHAUSTED', 'message': 'm', 'sources': []})
# Agent tool allowlist.
def tcall(name, inp, clay=True):
    return run('validate-tool-calls.dwl', {}, dict(v, clayEnabled=clay, reply={'toolCalls': [{'id': 't9', 'name': name, 'input': inp}]}))
tc_ok = tcall('discover_companies', {'profile': ' FinTech ', 'limit': 3})
check('tool allowlist: discover_companies allowed with Clay on; profile lower-cased, limit kept', tc_ok.get('ok') is True and tc_ok['calls'][0] == {'id': 't9', 'name': 'discover_companies', 'query': 'fintech', 'limit': 3})
check('tool allowlist: discover_companies without limit -> no limit key', tcall('discover_companies', {'profile': 'default'})['calls'][0] == {'id': 't9', 'name': 'discover_companies', 'query': 'default'})
check('tool allowlist: limit 6 / 2.5, bad profile, Clay off -> rejected', all(tcall(*a).get('ok') is False for a in [('discover_companies', {'profile': 'default', 'limit': 6}), ('discover_companies', {'profile': 'default', 'limit': 2.5}), ('discover_companies', {'profile': 'Bad Name!'}), ('discover_companies', {'profile': 'default'}, False)]))
# ================= 0.7.1 fix 1: Clay record choice (registrable domain, name equals / starts with root, never sub-brands) =================
def cr(rows, dom='salesforce.com'):
    return run('clay-company-response.dwl', {"data": rows, "has_more": False}, dict(vc, lookupDomain=dom))
def pm(rows, dom='salesforce.com', more=True):
    return run('clay-pick-match.dwl', {"data": rows, "has_more": more}, dict(vc, lookupDomain=dom))
five_subs = [{"name": "Trailhead by Salesforce", "domain": "salesforce.com", "size": "1,001-5,000"}, {"name": "Salesforce Ventures", "domain": "salesforce.com", "size": "51-200"},
             {"name": "Salesforce Foundation", "domain": "salesforce.com", "size": "201-500"}, {"name": "Salesforce Ben", "domain": "salesforce.com"}, {"name": "Dreamforce by Salesforce", "domain": "salesforce.com"}]
f5 = cr(five_subs)
check('0.7.1 fix1: 5 sub-brand records only -> nothing picked, honest warning lists them', f5['found'] is False and 'sub-brand or related brand' in f5['match_warning']['message'] and len(f5['match_warning']['returned']) == 5)
check('0.7.1 fix1: 5 sub-brands + the real Salesforce (smallest, last) -> Salesforce picked, clear', cr(five_subs + [{"name": "Salesforce", "domain": "salesforce.com", "size": "1-10"}])['name'] == 'Salesforce')
st = cr(five_subs + [{"name": "Salesforce Technologies Inc.", "domain": "salesforce.com", "size": "10,001+"}])
check('0.7.1 fix1: name STARTS with the root + plain ending ("Salesforce Technologies Inc.") -> picked without warning', st['found'] is True and st['name'] == 'Salesforce Technologies Inc.' and 'match_warning' not in st)
check('0.7.1 fix1: equal name beats starts-with even when smaller', cr([{"name": "Salesforce Technologies", "domain": "salesforce.com", "size": "10,001+"}, {"name": "salesforce", "domain": "salesforce.com", "size": "1-10"}])['name'] == 'salesforce')
sd = cr([{"name": "Trailhead by Salesforce", "domain": "salesforce.com", "size": "10,001+"}, {"name": "Salesforce", "domain": "help.salesforce.com", "size": "10,001+"}])
check('0.7.1 fix1: same registrable domain (help.salesforce.com) named Salesforce beats exact-domain Trailhead', sd['found'] is True and sd['name'] == 'Salesforce' and sd['domain'] == 'salesforce.com')
check('0.7.1 fix1: exact domain preferred over a sub-domain when both are named Salesforce', cr([{"name": "Salesforce", "domain": "help.salesforce.com", "size": "10,001+", "industry": "sub"}, {"name": "Salesforce", "domain": "salesforce.com", "size": "1-10", "industry": "exact"}])['industry'] == 'exact')
check('0.7.1 fix1: a sub-domain record with another name is never used', cr([{"name": "Acme Support", "domain": "help.salesforce.com"}])['found'] is False)
check('0.7.1 fix1: a different registrable domain (salesforce.org) is never used, even named Salesforce', cr([{"name": "Salesforce", "domain": "salesforce.org"}])['found'] is False)
check('0.7.1 fix1: never picks sub-brands: Ventures / Foundation / "X by Salesforce" / "Salesforce Platform Labs"', all(cr([{"name": n, "domain": "salesforce.com", "size": "10,001+"}])['found'] is False for n in ['Salesforce Ventures', 'Salesforce Foundation', 'Trailhead by Salesforce', 'Salesforce Platform Labs', 'Salesforce Ben']))
check('0.7.1 fix1: country domains: "Acme" for shop.acme.co.uk when asked acme.co.uk; root is acme', cr([{"name": "Acme Ltd", "domain": "shop.acme.co.uk"}], 'acme.co.uk')['name'] == 'Acme Ltd')
check('0.7.1 fix1: split words fit ("Hub Spot" for hubspot.com), case-insensitive ("SALESFORCE")', 'match_warning' not in cr([{"name": "Hub Spot, Inc.", "domain": "hubspot.com"}], 'hubspot.com') and cr([{"name": "SALESFORCE", "domain": "salesforce.com"}])['name'] == 'SALESFORCE')
p5 = pm(five_subs)
check('0.7.1 fix1: pick-match with 5 sub-brands -> not matched, asks for more once', p5['matched'] is False and p5['clearMatch'] is False and p5['needMore'] is True)
check('0.7.1 fix1: pick-match "Salesforce Technologies" -> clear, no more asked', pm([{"name": "Salesforce Technologies", "domain": "salesforce.com"}])['clearMatch'] is True and pm([{"name": "Salesforce Technologies", "domain": "salesforce.com"}])['needMore'] is False)
ren2 = cr([{"name": "Meta", "domain": "facebook.com", "size": "10,001+"}], 'facebook.com')
check('0.7.2: renamed company on the exact domain is now a mismatch (not scored)', ren2['found'] is False and 'renamed company' in ren2['match_warning']['message'])
mlim = open(f'{D}/clay-more-limit.dwl').read()
check('0.7.1 fix1: extra results come from clay.lookup.extraResults (default 9, kept 1-20)', "p('clay.lookup.extraResults')" in mlim and '"9"' in mlim and 'min([20' in mlim)

# ================= 0.7.1 fix 2: robust ICP draft extraction =================
dj = json.dumps(draft)
def pr2(text=None, content=None, stop='end_turn'):
    rep = {'text': text if text is not None else '', 'content': content if content is not None else [{'type': 'text', 'text': text or ''}], 'stopReason': stop}
    return run('icp-propose-read.dwl', {}, {'reply': rep})
cases = {'```json fence': 'Here it is:\n```json\n' + dj + '\n```\nLet me know!', 'plain ``` fence': '```\n' + dj + '\n```', 'prose before/after with braces': 'Draft {v1} below. ' + dj + ' Edit {anything} later.',
         'JSON string': json.dumps(dj), 'double-encoded string': json.dumps(json.dumps(dj)), 'leading/trailing spaces': '\n\n   ' + dj + '   \n'}
for k, txt in cases.items():
    r = pr2(txt)
    check('0.7.1 fix2: extracts the draft from ' + k, r['parseError'] is None and r['candidate']['name'] == draft['name'] and r['candidate']['version'].endswith('.draft'))
mb = pr2('', [{'type': 'thinking', 'thinking': 'Plan: {x}', 'signature': None}, {'type': 'text', 'text': dj[:50]}, {'type': 'text', 'text': dj[50:]}])
check('0.7.1 fix2: several text blocks joined (thinking skipped when text exists)', mb['candidate'] is not None and mb['shape']['source'] == 'text' and mb['shape']['block_types'] == 'thinking|text')
th = pr2('', [{'type': 'thinking', 'thinking': 'I will answer: ' + dj}], 'max_tokens')
check('0.7.1 fix2: no text but JSON in thinking -> used as last resort (validator still checks it)', th['candidate'] is not None and th['shape']['source'] == 'thinking')
for k, txt, code in [('garbage', 'I cannot help with that.', 'no_object_found'), ('cut-off JSON', dj[:300], 'unbalanced_braces'), ('broken JSON', '{"name": oops, }', 'invalid_json')]:
    r = pr2(txt)
    check('0.7.1 fix2: ' + k + ' -> candidate null, parse_error ' + code, r['candidate'] is None and r['shape']['parse_error'] == code and code in r['parseError'])
emp = pr2('', [], 'max_tokens')
check('0.7.1 fix2: empty reply cut at max_tokens -> empty_reply and the retry text says max_tokens', emp['candidate'] is None and emp['shape']['parse_error'] == 'empty_reply' and 'max_tokens' in emp['parseError'])
secret_txt = 'SECRETWORD ' * 30
sl = pr2(secret_txt)
check('0.7.1 fix2: the WARN log line has only safe facts (no model text)', 'SECRETWORD' not in sl['logLine'] and 'SECRETWORD' not in json.dumps(sl['shape']) and 'first_char=letter' in sl['logLine'] and 'length=330' in sl['logLine'])
def blk(fn, a, b):
    s = open(f'{D}/{fn}').read(); return s[s.index(a):s.index(b)]
check('0.7.1 fix2: JSON extract helpers identical in icp-propose-read and discover-why-read', blk('icp-propose-read.dwl', '// ---- JSON extract helpers', '// ---- end of JSON extract helpers') == blk('discover-why-read.dwl', '// ---- JSON extract helpers', '// ---- end of JSON extract helpers'))
garbage_read = pr2('no json here')
inv = run('icp-propose-invalid.dwl', {}, {'proposeRead': garbage_read, 'icpCheck': {'ok': False, 'errors': ['the ICP must be a JSON object like icp.json']}, 'proposeAttempt': 2})
check('0.7.1 fix2: 422 body: ICP_DRAFT_INVALID, reasons = the parse problem (not the validator echo), reply_shape, correlation_id', inv['error'] == 'ICP_DRAFT_INVALID' and 'no_object_found' in inv['reasons'][0] and inv['reply_shape']['parse_error'] == 'no_object_found' and inv['correlation_id'] == 'cid-test' and inv['attempts'] == 2)
inv2 = run('icp-propose-invalid.dwl', {}, {'proposeRead': rd, 'icpCheck': bad2, 'proposeAttempt': 2})
check('0.7.1 fix2: 422 body when JSON parsed but invalid -> validator reasons', inv2['reasons'] == bad2['errors'] and inv2['correlation_id'] == 'cid-test')
# Every HTTP error body carries correlation_id (static scan of the XML and the dw files that build HTTP error bodies).
import glob as _g
_bad = []
for _f in _g.glob(REPO + '/aria-mule/src/main/mule/*.xml'):
    _x = open(_f).read()
    for _m in re.finditer(r'<(?:ee:)?set-payload[^>]*?(?:/>|>.*?</(?:ee:)?set-payload>)', _x, re.S):
        if 'error' in _m.group(0) and 'correlation_id' not in _m.group(0) and 'resource=' not in _m.group(0) and 'reason: vars.searchError' not in _m.group(0): _bad.append(os.path.basename(_f))
    for _m in re.finditer(r'variableName="proposeResult" value="(#\[[^"]*)"', _x):
        if 'error' in _m.group(1) and 'correlation_id' not in _m.group(1): _bad.append(os.path.basename(_f) + ':proposeResult')
check('0.7.1 fix2: every inline HTTP error body in the XML includes correlation_id ' + str(_bad), _bad == [])
check('0.7.1 fix2: dw-built HTTP error bodies include correlation_id', all('correlation_id' in open(f'{D}/{f}').read() for f in ['icp-propose-invalid.dwl', 'discover-http-reply.dwl']))

# ================= 0.7.1 fix 3: discover reply hardening + Clay reply shapes =================
DOC = {"data": [{"clay_company_id": 123, "name": "Acme Bank", "size": "1,001-5,000 employees", "type": "Privately Held", "domain": "acmebank.com", "country": "United States", "industry": "Banking",
                 "location": "Boston, Massachusetts", "description": "A bank.", "linkedin_url": "https://www.linkedin.com/company/acmebank", "annual_revenue": "$100M-$500M", "total_funding_amount_range_usd": 25000000}],
       "has_more": True, "exhaustion_reason": None, "source_type": "companies", "period_quota": {"limit": 10000, "used": 3, "remaining": 9997, "resets_at": "2026-12-13T00:00:00.000Z"}}
EMPTY = {"data": [], "has_more": False, "exhaustion_reason": "no_more_results", "source_type": "companies", "period_quota": {"limit": 10000, "used": 0, "remaining": 10000, "resets_at": "2026-12-13T00:00:00.000Z"}}
PART = {"results": [{"company_name": "Partial Co", "website": "https://www.partial.io/about", "employee_count": 850, "industries": ["Software Development", "IT"], "location": {"city": "Austin", "state_or_province": "Texas", "country": "United States"}},
                    {"name": None, "domain": None}, {"name": "No Facts", "domain": "nofacts.dev", "size": None, "industry": None, "location": None, "country": None, "annual_revenue": None, "total_funding_amount_range_usd": None}]}
def chain(reply, req=None, why=None, cfg=None):
    req = req or dv({'profileId': 'default', 'limit': 5}); cfg = cfg or {'provider': 'clay', 'periodBudget': 10000, 'reserve': 100, 'signalsMax': 10, 'searchKeySet': False, 'aiKeySet': True}
    prr = run('discover-provider-read.dwl', reply, {})
    cc = run('discover-candidates.dwl', {}, {'providerResult': prr, 'discoverRequest': req, 'discoverConfig': cfg})
    rows = []
    # This provider-shape test intentionally includes all companies, including a row with no facts.
    audience = 'All companies'
    shape_profile = dict(ICP, description=audience, intent=dict(buyer=audience,offer='Example offer',stages=[],other=[],industries=[],countries=[],signals=[]),coverage=dict(fields=[],unrestricted=audience))
    check('Provider-shape fixture has an explicitly reviewed unrestricted audience', run('icp-validate.dwl',{},dict(icpCandidate=shape_profile))['ok'])
    for c in cc['candidates']:
        sc = run('icp-score.dwl', c, {'icp': ICP})
        plan = run('discover-signal-plan.dwl', {}, {'candidate': c, 'discoverConfig': cfg})
        qualification = run('discover-qualification.dwl', {}, {'candidate':c, 'icp':shape_profile, 'discoverRequest':req})
        rows.append({'payload': run('discover-row.dwl', {}, {'qualification':qualification, 'candidate': c, 'icpScore': sc, 'signalResult': None, 'signalsStatus': plan['status']})})
    rk_ = run('discover-rank.dwl', rows, {'discoverRequest': req})
    rws = run('discover-rows.dwl', {}, {'discoverRanked': rk_})
    base = {'discoverConfig': cfg, 'providerResult': prr, 'icp': ICP, 'icpProfile': 'default', 'clayQuery': q0, 'discoverCandidates': cc, 'discoverRanked': rk_, 'budgetCheck': b0, 'discoverRows': rws}
    mt = run('discover-meta.dwl', {}, base)
    rs = run('discover-response.dwl', {}, dict(base, discoverMeta=mt, whyRead=why, whyStatusCode='skipped'))
    body = run('discover-body.dwl', {}, {'discoverResponse': rs})
    return prr, cc, rs, body
p_doc, c_doc, r_doc, b_doc = chain(DOC, why={'lines': {'acmebank.com': 'US bank with 1,000+ staff.'}, 'status': 'ok'})
check('0.7.1 fix3: documented Clay shape -> 1 row, documented fields, funding number, quota, shape facts', p_doc['ok'] and p_doc['resultsReturned'] == 1 and p_doc['rows'][0]['domain'] == 'acmebank.com' and p_doc['rows'][0]['total_funding_amount_range_usd'] == 25000000 and p_doc['quota']['remaining'] == 9997 and p_doc['shape']['rows_key'] == 'data' and p_doc['shape']['source_type'] == 'companies' and 'clay_company_id' in p_doc['shape']['first_row_fields'])
check('0.7.1 fix3: documented shape -> full reply: exact 6 result fields, real score, why line, valid JSON body', [list(x) for x in r_doc['results']] == [['qualification','breakdown','data_coverage','missing_data','domain', 'company', 'score', 'tier', 'top_signals', 'why_fits']] and isinstance(r_doc['results'][0]['score'], (int, float)) and r_doc['results'][0]['why_fits'] == 'US bank with 1,000+ staff.' and json.loads(b_doc['body'])['meta']['clay_results_used'] == 1 and b_doc['status'] == 200)
p_e, c_e, r_e, b_e = chain(EMPTY)
check('0.7.1 fix3: EMPTY Clay result -> 200 with results [], counts 0, why_fits_status skipped, no crash', p_e['ok'] and p_e['rows'] == [] and r_e['results'] == [] and r_e['meta']['counts']['results'] == 0 and r_e['meta']['counts']['returned_by_provider'] == 0 and r_e['meta']['why_fits_status'] == 'skipped' and json.loads(b_e['body'])['results'] == [])
p_p, c_p, r_p, b_p = chain(PART)
pp0 = p_p['rows'][0]
check('0.7.1 fix3: partial/variant fields (results key, company_name, website URL, employee_count number, industries list, location object) normalised', p_p['shape']['rows_key'] == 'results' and pp0['name'] == 'Partial Co' and pp0['domain'] == 'https://www.partial.io/about' and pp0['size'] == '850' and pp0['industry'] == 'Software Development' and pp0['location'] == 'Austin, Texas, United States' and pp0['country'] == 'United States' and p_p['quota'] is None)
check('0.7.1 fix3: partial result -> row without domain dropped, all-null row still scored or null-safe, reply valid', c_p['dropped_no_domain'] == 1 and sorted(x['domain'] for x in r_p['results']) == ['nofacts.dev', 'partial.io'] and all(x['why_fits'] is None and x['top_signals'] == [] for x in r_p['results']) and json.loads(b_p['body'])['meta']['budget']['clay_remaining'] is None)
check('0.7.1 fix3: bare list and data.items variants read too', run('discover-provider-read.dwl', DOC['data'], {})['resultsReturned'] == 1 and run('discover-provider-read.dwl', {'data': {'items': DOC['data']}}, {})['shape']['rows_key'] == 'data.items')
pp = run('discover-provider-read.dwl', {'data': [], 'has_more': False, 'source_type': 'people'}, {})
check('0.7.1 fix3: Clay ran a people search -> PROVIDER_ERROR, not fake companies', pp['ok'] is False and pp['error'] == 'PROVIDER_ERROR' and pp['rows'] == [])
check('0.7.1 fix3: unreadable provider body -> ok with 0 rows (reported as empty, not 500)', run('discover-provider-read.dwl', 'not json', {}, ext='txt')['resultsReturned'] == 0)
mt0 = run('discover-meta.dwl', {}, {})
check('0.7.1 fix3: meta with every var missing -> no crash, numbers 0, lists []', mt0['counts'] == {'reviewed': 0, 'outside': 0, 'research': 0, 'dropped_by_model': 0, 'returned_by_provider': 0, 'dropped_no_domain': 0, 'excluded': 0, 'filtered_by_tier': 0, 'results': 0} and mt0['mapping']['industries'] == [] and mt0['budget']['used_by_discover'] == 0)
rs0 = run('discover-response.dwl', {}, {})
check('0.7.1 fix3: response with every var missing -> {results: [], meta {cached false, why_fits_status skipped, correlation_id}}', rs0['results'] == [] and rs0['meta'] == {'cached': False, 'why_fits_status': 'skipped', 'correlation_id': 'cid-test'})
odd = run('discover-response.dwl', {}, {'discoverRows': [{'domain': 'x.com', 'company': None, 'score': 'n/a', 'tier': 5, 'top_signals': None}, {'domain': None}, 'junk'], 'whyRead': {'lines': None}})
check('0.7.1 fix3: odd row values -> score/tier null, top_signals [], why_fits null; rows without domain dropped', odd['results'] == [{'breakdown':None,'data_coverage':None,'missing_data':None,'qualification':None,'domain': 'x.com', 'company': None, 'score': None, 'tier': None, 'top_signals': [], 'why_fits': None}])
rw0 = run('discover-rows.dwl', {}, {'discoverRanked': {'rows': [{'domain': 'a.io', 'score': None, 'top_signals': ['hiring', 7], 'facts': None}]}})
check('0.7.1 fix3: rows guard: non-text signals dropped, facts {}, signal_strength 0', rw0 == [{'breakdown':None,'data_coverage':None,'qualification':None,'domain': 'a.io', 'company': None, 'score': None, 'tier': None, 'top_signals': ['hiring'], 'signal_strength': 0, 'signals_status': 'unknown', 'missing_data': [], 'facts': {}}])
check('0.7.1 fix3: rank accepts parallel-foreach messages ({payload}) and plain rows, odd scores sort last', [r['domain'] for r in run('discover-rank.dwl', [{'payload': R('a.com', 50, 'C')}, R('b.com', 'x', None), R('c.com', 90, 'A')], {'discoverRequest': {}})['rows']] == ['c.com', 'a.com', 'b.com'])
G = lambda **kw: run('discover-gate.dwl', {}, kw)
okreq = {'ok': True, 'profileId': 'default', 'limit': 3, 'filters': {}}
# Both discovery entry points share this gate before provider access.
check('A saved profile without buyer requirements requires review', G(discoverRequest=okreq, icp=icp_kw, icpResolve={'ok':True}, discoverConfig={'provider':'clay','clayKeySet':True})['error'] == 'ICP_REVIEW_REQUIRED')
check('0.7.1 fix3: gate: 400 bad body, profile error passes through, 501 unknown provider, 503 no Clay key, null when ready', G(discoverRequest={'ok': False, 'message': 'bad'})['status'] == 400 and G(discoverRequest=okreq, icpResolve={'ok': False, 'status': 404, 'error': 'ICP_PROFILE_NOT_FOUND', 'message': 'm'})['error'] == 'ICP_PROFILE_NOT_FOUND' and G(discoverRequest=okreq, icpResolve={'ok': True}, discoverConfig={'provider': 'zoominfo'})['status'] == 501 and G(discoverRequest=okreq, icpResolve={'ok': True}, discoverConfig={'provider': 'clay', 'clayKeySet': False})['error'] == 'CLAY_NOT_CONFIGURED' and G(discoverRequest=okreq, icpResolve={'ok': True}, discoverConfig={'provider': 'mock'}) is None)
check('0.7.1 fix3: budget outcome 429 only for clay; provider outcome passes errors, null on success', run('discover-budget-outcome.dwl', {}, {'discoverConfig': {'provider': 'clay'}, 'budgetCheck': b1})['error'] == 'CLAY_BUDGET_EXHAUSTED' and run('discover-budget-outcome.dwl', {}, {'discoverConfig': {'provider': 'mock'}, 'budgetCheck': b1}) is None and run('discover-provider-outcome.dwl', {}, {'providerResult': pe['402']})['status'] == 429 and run('discover-provider-outcome.dwl', {}, {'providerResult': p_doc}) is None)
hr_e = run('discover-http-reply.dwl', {}, {'discoverOutcome': {'ok': False, 'status': 502, 'error': 'PROVIDER_ERROR', 'message': 'm'}})
hr_n = run('discover-http-reply.dwl', {}, {})
check('0.7.1 fix3: HTTP reply: errors are {error, message, correlation_id}; missing outcome -> 500 INTERNAL_ERROR', hr_e['status'] == 502 and json.loads(hr_e['body']) == {'error': 'PROVIDER_ERROR', 'message': 'm', 'correlation_id': 'cid-test'} and hr_n['status'] == 500 and json.loads(hr_n['body'])['error'] == 'INTERNAL_ERROR')
check('0.7.1 fix3: HTTP reply on success passes the JSON text through', run('discover-http-reply.dwl', {}, {'discoverOutcome': b_doc})['body'] == b_doc['body'])
check('0.7.1 fix3: signal plan: mock / no key / past limit / run', [run('discover-signal-plan.dwl', {}, {'candidate': {'discover_index': i}, 'discoverConfig': c})['status'] for i, c in [(0, {'provider': 'mock'}), (0, {'provider': 'clay', 'searchKeySet': False}), (10, {'provider': 'clay', 'searchKeySet': True, 'signalsMax': 10}), (2, {'provider': 'clay', 'searchKeySet': True, 'signalsMax': 10})]] == ['mock_provider', 'not_configured', 'skipped_limit', 'ran'])
def lg(ev, **kw):
    src = open(f'{D}/discover-log.dwl').read().replace('correlationId', '"cid-test"'); open(f'{tmp}/s.dwl', 'w').write(src); json.dump(dict(kw, logEvent=ev), open(f'{tmp}/vars.json', 'w')); open(f'{tmp}/p.json', 'w').write('{}')
    return subprocess.run([DW, 'run', '-i', f'payload={tmp}/p.json', '-i', f'vars={tmp}/vars.json', '-f', f'{tmp}/s.dwl'], capture_output=True, text=True, env=env).stdout.strip()
lp = lg('provider', discoverConfig={'provider': 'clay'}, providerResult=p_doc, clayStatus=200)
check('0.7.1 fix3: provider log line has shape facts (field names, rows_key, quota) but no company data', 'rows=1' in lp and 'rows_key=data' in lp and 'first_row_fields=clay_company_id|' in lp and 'quota_remaining=9997' in lp and 'Acme' not in lp and 'acmebank' not in lp and lp.endswith('correlation_id=cid-test'))
check('0.7.1 fix3: every log event works with no vars at all', all(lg(e).endswith('correlation_id=cid-test') for e in ['received', 'refused', 'cache_hit', 'budget_refused', 'provider', 'provider_failed', 'candidates', 'why', 'scored', 'done']))
dx = open(REPO + '/aria-mule/src/main/mule/discover.xml').read()
_inl = [m for m in re.findall(r'value="#\[([^"]*)\]"', dx) if re.search(r'[{}+]|\bif\b|\+\+|default \'', m)]
check('0.7.1 fix3: discover.xml has no inline DataWeave scripts (no CDATA, no inline objects/ifs) ' + str(_inl), 'CDATA' not in dx and _inl == [])
check('0.7.1 fix3: every discover step leaves a breadcrumb (reply split into meta/body/write/cache steps)', all(s in dx for s in ['discover_reply_meta', 'discover_reply_body', 'discover_reply_write', 'discover_cache_write', 'discover_provider_read', 'discover_rank']))
mk = run('discover-provider-read.dwl', MOCK, {})
check('0.7.1 fix3: mock fixture still reads (documented shape)', mk['ok'] and mk['resultsReturned'] == 4 and mk['shape']['rows_key'] == 'data')
# ================= 0.7.2 fix 1: fast ICP propose (reasoning off, own model, fail fast) =================
pq = lambda cfg: run('icp-propose-model-request.dwl', {}, {'proposeConfig': cfg, 'proposeMessages': msgs})
q_alt = pq({'model': 'openai/gpt-4.1-nano', 'maxTokens': 2500, 'reasoningOff': True})
check('0.7.2: request uses ai.propose.model and ai.propose.maxTokens, with thinking {type: disabled}', q_alt['model'] == 'openai/gpt-4.1-nano' and q_alt['max_tokens'] == 2500 and q_alt['thinking'] == {'type': 'disabled'})
check('0.7.2: ai.propose.reasoning "on" -> no thinking key sent', 'thinking' not in pq({'model': 'm', 'maxTokens': 3000, 'reasoningOff': False}))
check('0.7.2: missing config -> falls back to ai.model, 3000 tokens, reasoning off', pq({}) ['model'] == 'claude-haiku-4-5-20251001' and pq({})['max_tokens'] == 3000 and pq({})['thinking'] == {'type': 'disabled'})
check('0.7.2: prompt is compact (system under 3,000 characters; was the whole icp.json)', len(preq['system']) < 3000)
ex = json.loads(re.search(r'this example: (\{.*?\}) Allowed criteria', preq['system']).group(1))
check('0.7.2: the compact example itself passes the validator and the propose check', pcheck(ex)['ok'] is True)
cfgsrc = open(f'{D}/icp-propose-config.dwl').read()
check('0.7.2: config reads ai.propose.model / maxTokens / reasoning with safe defaults', all(s in cfgsrc for s in ["p(name)", "'ai.propose.model'", "'ai.propose.maxTokens'", "'ai.propose.reasoning'", '"3000"', '"off"']))
cy = open(REPO + '/aria-mule/src/main/resources/config/cloud.yaml').read()
check('0.7.2: cloud.yaml has ai.propose.model/reasoning/maxTokens/timeoutMs defaults', all(s in cy for s in ['propose:', 'model: "claude-haiku-4-5-20251001"', 'reasoning: "off"', 'maxTokens: "3000"', 'timeoutMs: "25000"']))
px = open(REPO + '/aria-mule/src/main/mule/icp-propose.xml').read()
check('0.7.2: per-try gateway timeout comes from ai.propose.timeoutMs; decision from dw/icp-propose-next.dwl', 'responseTimeout="${ai.propose.timeoutMs}"' in px and 'icp-propose-next.dwl' in px and "vars.proposeNext.action == 'retry'" in px)
def nxt(read, check_, attempt):
    return run('icp-propose-next.dwl', {}, {'proposeRead': read, 'icpCheck': check_, 'proposeAttempt': attempt})
thinking_only = pr2('', [{'type': 'thinking', 'thinking': 'Let me think ' * 2000}], 'max_tokens')
check('0.7.2: thinking-only reply cut at max_tokens -> FAIL FAST on attempt 1 (no retry)', nxt(thinking_only, {'ok': False, 'errors': ['x']}, 1) == {'action': 'fail', 'code': 'no_answer_max_tokens'})
empty_mt = pr2('', [], 'max_tokens')
check('0.7.2: empty reply at max_tokens -> fail fast too', nxt(empty_mt, {'ok': False}, 1)['action'] == 'fail')
check('0.7.2: parseable but INVALID draft on attempt 1 -> retry (kept)', nxt(rd, bad2, 1) == {'action': 'retry', 'code': None})
check('0.7.2: text reply with no JSON (end_turn) on attempt 1 -> retry (kept)', nxt(pr2('Sorry, here is my plan.'), {'ok': False}, 1)['action'] == 'retry')
check('0.7.2: text cut off at max_tokens (unbalanced JSON) -> retry, since there was a text answer', nxt(pr2(dj[:200], None, 'max_tokens'), {'ok': False}, 1)['action'] == 'retry')
check('0.7.2: still invalid on attempt 2 -> fail invalid_after_retry; valid -> done', nxt(rd, bad2, 2) == {'action': 'fail', 'code': 'invalid_after_retry'} and nxt(rd, good, 1) == {'action': 'done', 'code': None})
ff = run('icp-propose-invalid.dwl', {}, {'proposeRead': thinking_only, 'proposeNext': {'action': 'fail', 'code': 'no_answer_max_tokens'}, 'icpCheck': {'ok': False, 'errors': ['the ICP must be a JSON object like icp.json']}, 'proposeAttempt': 1})
check('0.7.2: fail-fast 422 body: code no_answer_max_tokens, retried false, clear reason, reply_shape, correlation_id', ff['error'] == 'ICP_DRAFT_INVALID' and ff['code'] == 'no_answer_max_tokens' and ff['retried'] is False and 'whole token budget thinking' in ff['reasons'][0] and ff['reply_shape']['stop_reason'] == 'max_tokens' and ff['reply_shape']['source'] == 'thinking' and ff['correlation_id'] == 'cid-test')
ar = run('icp-propose-invalid.dwl', {}, {'proposeRead': rd, 'proposeNext': {'action': 'fail', 'code': 'invalid_after_retry'}, 'icpCheck': bad2, 'proposeAttempt': 2})
check('0.7.2: after-retry 422 body: code invalid_after_retry, retried true, validator reasons', ar['code'] == 'invalid_after_retry' and ar['retried'] is True and ar['reasons'] == bad2['errors'])

# ================= 0.7.2 fix 2: only records named like the domain are scored =================
ein = cr([{"name": "Einstein Analytics", "domain": "salesforce.com", "size": "1,001-5,000", "industry": "Software Development"}])
check('0.7.2: Einstein Analytics on salesforce.com -> NOT used, CLAY_DOMAIN_MISMATCH path (found false, lists it)', ein['found'] is False and 'name' not in ein and ein['match_warning']['returned'] == [{'domain': 'salesforce.com', 'name': 'Einstein Analytics'}] and 'not scored' in ein['match_warning']['message'])
ein_acc = run('account-context.dwl', {}, {'lookupDomain': 'salesforce.com', 'clayError': None, 'clayStatus': 200, 'profile': ein, 'clayQuota': None, 'accountCached': False})
ein_row = run('icp-add-result.dwl', {}, {'icpResults': [], 'account': ein_acc, 'icpScore': None, 'icp': ICP})[0]
check('0.7.2: ICP row for Einstein Analytics: score null, error CLAY_DOMAIN_MISMATCH, warning shown', ein_row['score'] is None and ein_row['error']['code'] == 'CLAY_DOMAIN_MISMATCH' and ein_row['match_warning']['returned'][0]['name'] == 'Einstein Analytics')
mixed = cr([{"name": "Einstein Analytics", "domain": "salesforce.com", "size": "10,001+"}, {"name": "Tableau", "domain": "salesforce.com", "size": "5,001-10,000"}, {"name": "Trailhead by Salesforce", "domain": "salesforce.com"}, {"name": "Slack", "domain": "slack.com"}])
check('0.7.2: no record named like the domain (Einstein, Tableau, Trailhead, Slack) -> mismatch listing all 4', mixed['found'] is False and [x['name'] for x in mixed['match_warning']['returned']] == ['Einstein Analytics', 'Tableau', 'Trailhead by Salesforce', 'Slack'])
check('0.7.2: Einstein Analytics plus the real Salesforce -> Salesforce scored', cr([{"name": "Einstein Analytics", "domain": "salesforce.com", "size": "10,001+"}, {"name": "Salesforce, Inc.", "domain": "salesforce.com", "size": "10,001+"}])['name'] == 'Salesforce, Inc.')
pk_e = pm([{"name": "Einstein Analytics", "domain": "salesforce.com"}])
check('0.7.2: pick-match with only Einstein Analytics -> not matched, asks Clay for more once', pk_e['matched'] is False and pk_e['needMore'] is True)
check('0.7.2: plain endings still fit (Inc, Technologies, Software, Group)', all('match_warning' not in cr([{"name": n, "domain": "salesforce.com"}]) for n in ['Salesforce Inc', 'Salesforce Technologies', 'Salesforce Software', 'Salesforce Group']))
# ================= 0.7.3: ICP propose weight safety net (80-120 rescaled to exactly 100) =================
def wdraft(weights):
    # The compact example from the prompt, with new weights.
    d = copy.deepcopy(ex)
    for c, w in zip(d['criteria'], weights):
        # Scale each band/group's points to the new weight (0 for a negative weight).
        for b in (c.get('bands') or []) + (c.get('groups') or []): b['points'] = max(0, round(b['points'] * w / c['weight']))
        c['weight'] = w
    return d
def wtop(d):
    # Top points per criterion: first band/group's points (the example lists the best first).
    return [((c.get('bands') or c.get('groups'))[0]['points']) for c in d['criteria']]
def norm(d): return run('icp-propose-normalize.dwl', {}, {'icpCandidate': d})
n90 = norm(wdraft([36, 32, 22]))
check('0.7.3: weights adding up to 90 -> rescaled to 40/36/24 (sum 100), normalized true, original 90', n90['normalized'] is True and n90['originalSum'] == 90 and [c['weight'] for c in n90['candidate']['criteria']] == [40, 36, 24])
check('0.7.3: rescaled 90 draft passes the validator and the propose check; points stay within the new weights', pcheck(n90['candidate'])['ok'] is True and all(p <= c['weight'] for c, p in zip(n90['candidate']['criteria'], wtop(n90['candidate']))))
n110 = norm(wdraft([44, 38, 28]))
check('0.7.3: weights adding up to 110 -> rescaled to 40/35/25 (sum 100), normalized true, original 110', n110['normalized'] is True and n110['originalSum'] == 110 and [c['weight'] for c in n110['candidate']['criteria']] == [40, 35, 25] and pcheck(n110['candidate'])['ok'] is True)
n100 = norm(copy.deepcopy(ex))
check('0.7.3: weights adding up to 100 -> unchanged, normalized false', n100['normalized'] is False and n100['candidate'] == ex)
n70 = norm(wdraft([30, 20, 20]))
check('0.7.3: weights adding up to 70 -> not rescaled, still rejected by the validator', n70['normalized'] is False and n70['originalSum'] == 70 and pcheck(n70['candidate'])['ok'] is False and any('add up to 100' in e for e in pcheck(n70['candidate'])['errors']))
nneg = norm(wdraft([-10, 50, 50]))
check('0.7.3: a negative weight -> not rescaled, rejected by the validator', nneg['normalized'] is False and nneg['originalSum'] is None and pcheck(nneg['candidate'])['ok'] is False)
check('0.7.3: weights 28/28/29 (sum 85) -> whole numbers adding up to exactly 100', sum(c['weight'] for c in norm(wdraft([28, 28, 29]))['candidate']['criteria']) == 100)
check('0.7.3: edges 80 and 120 are rescaled; 79 and 121 are not', norm(wdraft([40, 20, 20]))['normalized'] is True and norm(wdraft([40, 40, 40]))['normalized'] is True and norm(wdraft([39, 20, 20]))['normalized'] is False and norm(wdraft([41, 40, 40]))['normalized'] is False)
nresp = run('icp-propose-response.dwl', {}, {'icpCheck': pcheck(n90['candidate']), 'proposeRequest': pr0['proposeRequest'], 'proposeAttempt': 1, 'reply': {'model': 'm1'}, 'usage': {}, 'proposeNorm': n90})
check('0.7.3: response says weights_normalized true and original_weight_sum 90', nresp['weights_normalized'] is True and nresp['original_weight_sum'] == 90)
check('0.7.3: response without rescale says weights_normalized false and no original_weight_sum', presp['weights_normalized'] is False and 'original_weight_sum' not in presp)
check('0.7.3: icp-propose.xml runs the normalizer before the validator', px.index('resource="dw/icp-propose-normalize.dwl"') < px.index('resource="dw/icp-validate.dwl"') and 'value="#[vars.proposeNorm.candidate]"' in px)
check('0.7.3: prompt states the weights rule firmly and bands vs groups per type', '90 or 110 is wrong' in preq['system'] and 'money_bands criteria use \"bands\"' in preq['system'] and 'never groups' in preq['system'])
# ================= 0.7.6: scoring spread and honesty =================
# Region keys from the web app ("north_america", "eu") become real Clay country names, not "Northamerica".
q76 = run('discover-clay-query.dwl', {}, {'icp': ICP, 'discoverRequest': dv({'profileId': 'default', 'filters': {'regions': ['north_america', 'uk_ireland', 'Germany']}})})
check('0.7.6: region keys expand to countries; plain country names still work', q76['used']['countries'] == ['United States', 'Canada', 'United Kingdom', 'Ireland', 'Germany'] and 'Northamerica' not in q76['query'])
# A criterion with weight 0 is "not weighted", not missing data; data_coverage reports how much of the weight had data.
icp0 = copy.deepcopy(ICP); icp0['criteria'][2]['weight'] = 0; icp0['criteria'][1]['weight'] = 45
s0 = run('icp-score.dwl', {'found': True, 'size': '10,001+', 'industry': 'Banking', 'country': 'United States'}, {'icp': icp0})
check('0.7.6: weight-0 revenue not listed as missing; tech missing -> data_coverage 90', 'revenue' not in s0['missing_data'] and s0['missing_data'] == ['tech_stack'] and s0['data_coverage'] == 90)
check('0.7.6: sparse profile -> data_coverage 0', run('icp-score.dwl', {'found': True}, {'icp': ICP})['data_coverage'] == 0)
# Own partner / integration / marketplace pages never count as tech the company uses (Snowflake partners page false positive).
t_pp = tech_sig([{"title": "Snowflake Partner Network | Snowflake", "url": "https://www.snowflake.com/en/partners/", "content": "Partners include Salesforce, SAP, Oracle and Workday ...", "score": 0.9}, {"title": "Integrations", "url": "https://snowflake.com/integrations?x=1", "content": "ServiceNow connector", "score": 0.5}], acx(lookupDomain='snowflake.com', profile=dict(rT2, name='Snowflake')), 'snowflake.com')
check('0.7.6: own partners and integrations pages -> tech_gaps not detected', t_pp['status'] == 'not_detected' and t_pp['vendors'] == [])
# AI drafts must have an industry criterion.
ni = copy.deepcopy(rd['candidate']); ni['criteria'] = [c for c in ni['criteria'] if c['id'] != 'industry']; tot = sum(c['weight'] for c in ni['criteria']); ni['criteria'][0]['weight'] += 100 - tot
for b in ni['criteria'][0].get('bands', []): b['points'] = min(b['points'], ni['criteria'][0]['weight'])
bad_ni = pcheck(ni)
check('0.7.6: AI draft may omit industry', bad_ni['ok'] is True)
check('0.7.6: prompt allows industry to be omitted and supports graded bands', 'Always include the industry criterion' not in preq['system'] and '3 or 4 bands' in preq['system'])

# ================= 0.8.0: Engage (grounded outreach) and MCP =================
BRIEF = {"domain": "stripe.com", "company": "Stripe", "verdict": {"label": "Great fit, reach out now", "fit": "strong", "timing": "hot"},
  "fit": {"score": 86, "tier": "A", "breakdown": [{"criterion": "employees", "label": "Employees", "value": "5,001-10,000", "points": 25, "max": 25},
                                                  {"criterion": "revenue", "label": "Revenue", "value": None, "points": 0, "max": 15},
                                                  {"criterion": "industry", "label": "Industry", "value": "Financial Services", "points": 20, "max": 20}]},
  "signals": [{"signal": "funding", "status": "detected", "strength": 3, "evidence": "Stripe raises $694M in tender offer (TechCrunch)", "source_url": "https://techcrunch.com/x", "as_of": "2026-10-02"},
              {"signal": "hiring_surge", "status": "detected", "strength": 2, "evidence": "2 hiring pages mention RevOps roles", "source_url": "https://stripe.com/jobs", "as_of": None},
              {"signal": "website_traffic", "status": "not_available", "strength": 0}]}
OICP = {"name": "Mid-market fintech", "pain_points": ["Manual lead research eats SDR time", "CRM data goes stale"]}
ev = run('outreach-evidence.dwl', {}, {'brief': BRIEF, 'icp': OICP})
check('0.8.0 outreach evidence: S1,S2 signals, F1,F2 facts (revenue had no points), P1,P2 pains', [e['id'] for e in ev] == ['S1', 'S2', 'F1', 'F2', 'P1', 'P2'] and ev[0]['source_url'] == 'https://techcrunch.com/x' and ev[2]['text'] == 'Employees: 5,001-10,000')
ORQ = {'domain': 'stripe.com', 'seller': 'We sell ARIA, an account-intelligence tool. 15-minute demo.', 'tone': 'concise', 'persona': None}
def ock(draft): return run('outreach-check.dwl', {}, {'reply': {'text': draft if isinstance(draft, str) else json.dumps(draft)}, 'outreachEvidence': ev, 'outreachRequest': ORQ})
good_body = "Hi {{first_name}},\n\nCongrats on the $694M tender offer. Growing teams like yours often find that manual lead research eats SDR time and CRM data goes stale fast. ARIA scores every account against your ideal customer profile, checks dated buying signals with sources, and drafts outreach your reps approve before anything is sent. Would a 15-minute call next week be useful to see it on a few of your target accounts? Happy to keep it short and specific to your RevOps hiring plans.\n\n{{sender_name}}"
good = {"subject": "Stripe's tender offer and RevOps hiring", "body": good_body, "claims": [{"text": "Stripe raised $694M in a tender offer", "evidence": ["S1"]}, {"text": "Stripe is hiring RevOps roles", "evidence": ["S2"]}], "roles_to_target": [{"role": "VP of Revenue Operations", "why": "Owns CRM data quality", "evidence": ["P2", "S2"]}]}
g = ock("Here you go:\n```json\n" + json.dumps(good) + "\n```")
check('0.8.0 outreach check: grounded draft in a code fence passes all checks', g['ok'] is True and all(g['checks'].values()) and g['roles_to_target'][0]['role'] == 'VP of Revenue Operations')
bad = dict(good, body=good_body.replace('$694M tender offer', '$900M Series H'))
b1 = ock(bad)
check('0.8.0 outreach check: invented number 900 is caught', b1['ok'] is False and b1['checks']['no_invented_numbers'] is False and any('900' in e for e in b1['errors']))
b2 = ock(dict(good, claims=[{"text": "Stripe is moving to Salesforce", "evidence": ["S9"]}]))
check('0.8.0 outreach check: a claim citing an unknown evidence id is caught', b2['ok'] is False and b2['checks']['every_claim_cited'] is False)
b3 = ock(dict(good, body=good_body.replace('{{first_name}}', '[First Name]')))
check('0.8.0 outreach check: [First Name] placeholder is caught', b3['ok'] is False and b3['checks']['no_unfilled_placeholders'] is False)
check('0.8.0 outreach check: non-JSON answer is caught', ock('Sure! Here is an email...')['ok'] is False)
check('0.8.0 outreach check: too-short body is caught', ock(dict(good, body='Hi {{first_name}}, quick chat?'))['checks']['length_ok'] is False)
ov = run('outreach-validate.dwl', {'domain': 'https://www.Stripe.com/pricing', 'tone': 'Warm'}, {})
check('0.8.0 outreach validate: tidies domain, tone lower-cased', ov['ok'] is True and ov['domain'] == 'stripe.com' and ov['tone'] == 'warm')
check('0.8.0 outreach validate: bad tone / bad domain rejected', run('outreach-validate.dwl', {'domain': 'stripe.com', 'tone': 'salesy'}, {})['ok'] is False and run('outreach-validate.dwl', {'domain': 'nope'}, {})['ok'] is False)
oreq = run('outreach-model-request.dwl', {}, {'outreachRequest': dict(ORQ), 'brief': BRIEF, 'outreachEvidence': ev, 'icp': OICP, 'outreachConfig': {'model': 'm', 'maxTokens': 1500, 'reasoningOff': True}})
check('0.8.0 outreach request: evidence ids in prompt, URLs kept out, thinking disabled', '"S1"' in oreq['messages'][0]['content'] and 'techcrunch' not in oreq['messages'][0]['content'] and oreq['thinking'] == {'type': 'disabled'})
# account brief verdict rules match aria-web lib/verdict.ts.
def brief(score, tier, sigs, clay_error=None):
    return run('account-brief.dwl', {}, {'briefFit': {'domain': 'x.com', 'score': score, 'tier': tier}, 'briefTiming': {'signals': sigs, **({'clay_error': clay_error} if clay_error else {})}})['verdict']
HOT = [{'signal': 'funding', 'status': 'detected', 'strength': 3}]
WEAK = [{'signal': 'news_mentions', 'status': 'detected', 'strength': 1}, {'signal': 'funding', 'status': 'not_detected', 'strength': 0}]
UNK = [{'signal': 'headcount_growth', 'status': 'not_available', 'strength': 0}, {'signal': 'funding', 'status': 'not_detected', 'strength': 0}]
check('0.8.0 brief verdict: A + hot -> Great fit, reach out now', brief(86, 'A', HOT)['label'] == 'Great fit, reach out now')
check('0.8.0 brief verdict: A + one weak signal -> Great fit, wait', brief(86, 'A', WEAK)['label'] == 'Great fit, wait')
check('0.8.0 brief verdict: A + nothing detected but unknowns -> timing unknown', brief(86, 'A', UNK)['label'] == 'Great fit, timing unknown')
check('0.8.1 brief verdict: B + hot -> Good fit, reach out now; D + hot -> Weak fit, hot signals; no score -> Cannot score', brief(70, 'B', HOT)['label'] == 'Good fit, reach out now' and brief(20, 'D', WEAK)['label'] == 'Low priority' and brief(20, 'D', HOT)['label'] == 'Weak fit, hot signals' and brief(None, None, HOT)['label'] == "Can't score")
# MCP: calls are shaped for the shared gatekeeper.
mc = run('mcp-tool-call.dwl', {'profileId': 'fintech', 'limit': 3}, {'mcpTool': 'discover_companies'})
check('0.8.0 mcp tool call: discover profileId becomes profile; account_brief checked as icp_score', mc['toolCalls'][0]['input']['profile'] == 'fintech' and run('mcp-tool-call.dwl', {'domain': 'stripe.com'}, {'mcpTool': 'account_brief'})['toolCalls'][0]['name'] == 'icp_score')
vmc = run('validate-tool-calls.dwl', {}, {'reply': run('mcp-tool-call.dwl', {'domain': 'HTTPS://www.Stripe.com/x'}, {'mcpTool': 'account_brief'}), 'clayEnabled': True})
check('0.8.0 mcp tool call passes the same gatekeeper: domain tidied', vmc['ok'] is True and vmc['calls'][0]['query'] == 'stripe.com')
cr_ = run('mcp-caller-creds.dwl', {'sessionId': 's1', 'additionalProperties': {'Client_ID': ['abc'], 'client_secret': ['xyz']}}, {})
check('0.8.0 mcp caller creds: headers read case-insensitively, present true', cr_ == {'sessionId': 's1', 'clientId': 'abc', 'clientSecret': 'xyz', 'present': True})
check('0.8.0 mcp caller creds: no headers -> present false', run('mcp-caller-creds.dwl', {'sessionId': 's1', 'additionalProperties': {}}, {})['present'] is False)

# ================= 0.8.1: AI signal reader (AI judges, Mule verifies) =================
NOW81 = 1794000000  # fixed "now" (2026-11-07)
def rfcd(days): 
    import datetime; return (datetime.datetime.utcfromtimestamp(NOW81 - days * 86400)).strftime('%a, %d %b %Y %H:%M:%S GMT')
ACC81 = {'profile': {'found': True, 'name': 'Acme Robotics', 'type': 'Privately Held'}}
SRCH81 = {'funding': {'ok': True, 'results': [
            {'title': 'Acme Robotics secures $50M Series B to scale warehouse bots', 'snippet': 'Acme Robotics announced it has secured $50M in Series B funding led by Foo Ventures.', 'url': 'https://news.example.com/acme-b', 'published_date': rfcd(20)},
            {'title': 'Old: Acme raises seed', 'snippet': 'acme robotics seed', 'url': 'https://news.example.com/old', 'published_date': rfcd(500)},
            {'title': 'Unrelated startup raises $10M', 'snippet': 'Something else entirely', 'url': 'https://news.example.com/other', 'published_date': rfcd(5)}]},
          'news': {'ok': True, 'results': [{'title': 'Acme Robotics launches Atlas picker for grocers', 'snippet': 'Acme Robotics today launched Atlas, a picking robot for grocery chains.', 'url': 'https://news.example.com/atlas', 'published_date': rfcd(10)}]},
          'hiring': {'ok': True, 'results': [{'title': 'Careers at Acme Robotics', 'snippet': 'Acme Robotics is hiring 40 engineers across Boston and Austin.', 'url': 'https://acmerobotics.com/careers'}]},
          'tech': {'ok': True, 'results': []}}
c81 = run('signals-ai-candidates.dwl', {}, {'signalSearches': SRCH81, 'account': ACC81, 'lookupDomain': 'acmerobotics.com', 'signalNowSec': NOW81})
check('0.8.1 ai candidates: only about-us results inside their window, numbered R1..', [i['url'] for i in c81['items']] == ['https://news.example.com/acme-b', 'https://news.example.com/atlas', 'https://acmerobotics.com/careers'] and c81['items'][0]['id'] == 'R1' and c81['isPublic'] is False)
# 0.9.2: the request to the AI must build (a bare "$" in a DataWeave string crashed it with MULE:EXPRESSION on live).
rq81 = run('signals-ai-request.dwl', {}, {'aiCandidates': c81, 'lookupDomain': 'acmerobotics.com', 'signalsAiConfig': {'model': 'm', 'maxTokens': 1200, 'reasoningOff': True}})
check('0.9.2 ai request: builds, shows the 50M example, lists the numbered results', '50M or null' in rq81['system'] and '"R1"' in rq81['messages'][0]['content'] and rq81['temperature'] == 0)
def ver(findings, cand=None):
    return run('signals-ai-verify.dwl', {}, {'signalsAiReply': {'text': json.dumps({'findings': findings})}, 'aiCandidates': cand or c81})
v_ok = ver([{'result': 'R1', 'type': 'funding', 'quote': 'Acme Robotics secures $50M Series B', 'amount': '$50M'},
            {'result': 'R2', 'type': 'event', 'quote': 'today launched Atlas, a picking robot for grocery chains', 'amount': None},
            {'result': 'R3', 'type': 'hiring', 'quote': 'Acme Robotics is hiring 40 engineers', 'amount': None}])
check('0.8.1 ai verify: exact quotes pass (funding, event, hiring) with the source URL attached by Mule', len(v_ok['verified']) == 3 and v_ok['verified'][0]['url'] == 'https://news.example.com/acme-b' and v_ok['rejected'] == [])
v_para = ver([{'result': 'R1', 'type': 'funding', 'quote': 'Acme Robotics raised fifty million dollars', 'amount': None}])
check('0.8.1 ai verify: a paraphrased (not word-for-word) quote is rejected', v_para['verified'] == [] and 'word for word' in v_para['rejected'][0]['reason'])
v_amt = ver([{'result': 'R1', 'type': 'funding', 'quote': 'Acme Robotics secures $50M Series B', 'amount': '$80M'}])
check('0.8.1 ai verify: an amount that is not in the quote is rejected', v_amt['verified'] == [] and 'amount' in v_amt['rejected'][0]['reason'])
v_id = ver([{'result': 'R9', 'type': 'funding', 'quote': 'Acme Robotics secures $50M Series B'}])
check('0.8.1 ai verify: an unknown result id is rejected', v_id['verified'] == [] and v_id['rejected'][0]['reason'] == 'unknown result id')
v_pub = ver([{'result': 'R1', 'type': 'funding', 'quote': 'Acme Robotics secures $50M Series B'}], dict(c81, isPublic=True))
check('0.8.1 ai verify: funding for a public company is rejected', v_pub['verified'] == [] and 'public' in v_pub['rejected'][0]['reason'])
check('0.8.1 ai verify: a non-JSON answer gives ok false and nothing verified', run('signals-ai-verify.dwl', {}, {'signalsAiReply': {'text': 'I think they raised money'}, 'aiCandidates': c81}) == {'ok': False, 'verified': [], 'rejected': []})
RULES81 = {'signals': [{'signal': 'funding', 'status': 'not_detected', 'strength': 0}, {'signal': 'hiring_surge', 'status': 'detected', 'strength': 3, 'evidence': 'rules saw 3 pages'},
                       {'signal': 'tech_gaps', 'status': 'not_detected', 'strength': 0}, {'signal': 'website_traffic', 'status': 'not_available', 'strength': 0},
                       {'signal': 'news_mentions', 'status': 'detected', 'strength': 1}, {'signal': 'headcount_growth', 'status': 'not_available', 'strength': 0}], 'summary': {}}
m81 = run('signals-ai-merge.dwl', {}, {'signalResult': RULES81, 'aiVerified': v_ok, 'aiStatus': 'used'})
sig = {x['signal']: x for x in m81['signals']}
check('0.8.1 ai merge: verified funding (20 days) upgrades not_detected -> strength 3, method ai_verified, quote kept', sig['funding']['strength'] == 3 and sig['funding']['method'] == 'ai_verified' and sig['funding']['amount'] == '$50M')
check('0.8.1 ai merge: AI never lowers a signal (rules hiring 3 > AI hiring 1 stays rules)', sig['hiring_surge']['strength'] == 3 and sig['hiring_surge']['method'] == 'rules')
check('0.8.1 ai merge: one verified event raises news 1 -> 2; summary recomputed; audit trail present', sig['news_mentions']['strength'] == 2 and m81['summary']['total_strength'] == 8 and m81['summary']['top_signals'][0] == 'funding' and m81['ai_reader']['verified'] == 3)
m_off = run('signals-ai-merge.dwl', {}, {'signalResult': RULES81, 'aiVerified': None, 'aiStatus': 'failed'})
check('0.8.1 ai merge: AI failed -> rules unchanged, every signal method rules', [x['strength'] for x in m_off['signals']] == [0, 3, 0, 0, 1, 0] and all(x['method'] == 'rules' for x in m_off['signals']) and m_off['ai_reader']['status'] == 'failed')
# 0.8.1: own docs / app pages never count as tech the company uses (docs.stripe.com/use-stripe-apps/netsuite false positive, seen live).
t_docs = tech_sig([{"title": "NetSuite app overview", "url": "https://docs.stripe.com/use-stripe-apps/netsuite/overview", "content": "Sync Stripe with NetSuite", "score": 0.9}, {"title": "Stripe for Salesforce", "url": "https://stripe.com/salesforce-connector", "content": "Salesforce", "score": 0.5}], acx(lookupDomain='stripe.com', profile=dict(rT2, name='Stripe')), 'stripe.com')
check('0.8.1: own docs site and app/connector pages -> tech_gaps not detected', t_docs['status'] == 'not_detected' and t_docs['vendors'] == [])
check('0.8.1 outreach: tech_gaps is never used as email evidence; prompt forbids describing the data', all(e['id'][0] != 'S' or 'tech_gaps' not in e['text'] for e in run('outreach-evidence.dwl', {}, {'brief': dict(BRIEF, signals=BRIEF['signals'] + [{'signal': 'tech_gaps', 'status': 'detected', 'strength': 1, 'evidence': 'Mentions: SAP'}]), 'icp': OICP})) and 'never mention signals' in oreq['system'])

# ================= 0.9.0: Monitor (watchlist snapshots and alerts) =================
WB = {'company': 'Acme', 'verdict': {'label': 'Good fit, reach out now', 'fit': 'mid', 'timing': 'hot'}, 'fit': {'score': 70, 'tier': 'B'},
      'signals': [{'signal': 'funding', 'status': 'detected', 'strength': 3, 'evidence': 'Acme secures $50M', 'source_url': 'https://n.example/a', 'as_of': '2026-11-01'},
                  {'signal': 'hiring_surge', 'status': 'detected', 'strength': 1, 'evidence': '1 hiring page'}, {'signal': 'news_mentions', 'status': 'not_detected', 'strength': 0}]}
snap = run('watch-snapshot.dwl', {}, {'brief': WB})
check('0.9.0 watch snapshot: verdict, score and the three timing strengths', snap['verdict'] == 'Good fit, reach out now' and snap['strengths'] == {'funding': 3, 'hiring_surge': 1, 'news_mentions': 0} and snap['funding_as_of'] == '2026-11-01')
def wdiff(last, snapshot=None, brief=None): return run('watch-diff.dwl', {}, {'watchEntry': {'domain': 'acme.com', 'last': last}, 'snapshot': snapshot or snap, 'brief': brief or WB})
d0 = wdiff(None)
check('0.9.0 watch diff: first check of a ready account -> one ready_now alert with a source', len(d0) == 1 and d0[0]['kind'] == 'ready_now' and d0[0]['source_url'] == 'https://n.example/a' and d0[0]['domain'] == 'acme.com')
check('0.9.0 watch diff: nothing changed -> no alerts', wdiff(snap) == [])
old_s = dict(snap, verdict='Good fit, wait', timing='weak', strengths={'funding': 1, 'hiring_surge': 1, 'news_mentions': 0}, funding_as_of=None)
d1 = wdiff(old_s)
check('0.9.0 watch diff: verdict changed to ready + funding got stronger -> ready_now and signal_up', sorted(a['kind'] for a in d1) == ['ready_now', 'signal_up'] and any('Was: Good fit, wait' == a['detail'] for a in d1))
d2 = wdiff(dict(snap, funding_as_of='2026-06-01'))
check('0.9.0 watch diff: same strength but a newer funding date -> new_funding', [a['kind'] for a in d2] == ['new_funding'])
cold = dict(snap, verdict='Low priority', fit='weak', timing='weak')
check('0.9.0 watch diff: first check of a cold account -> no alert', wdiff(None, cold) == [])
feed = run('watch-feed-update.dwl', {}, {'runAlerts': [{'id': 'n1'}], 'storedFeed': json.dumps([{'id': 'o%d' % i} for i in range(60)])})
feed = json.loads(feed) if isinstance(feed, str) else feed
check('0.9.0 watch feed: new alerts first, capped at 50', feed[0]['id'] == 'n1' and len(feed) == 50)
wv = run('watch-add-validate.dwl', {'domain': 'HTTPS://www.Acme.com/about', 'profile': 'Fintech'}, {})
check('0.9.0 watch add: tidies domain and profile; bad domain rejected', wv == {'ok': True, 'domain': 'acme.com', 'profile': 'fintech'} and run('watch-add-validate.dwl', {'domain': 'x'}, {})['ok'] is False)

# ================= 0.9.1: search stays inside the sizes that can fit; weak signals are not "hot" =================
SMALL = copy.deepcopy(ICP)
for c in SMALL['criteria']:
    if c['id'] == 'employees': c['bands'] = [{'min': 0, 'points': c['weight']}, {'min': 21, 'points': c['weight'] // 2}, {'min': 50, 'points': 5}, {'min': 200, 'points': 0}]
q91 = run('discover-clay-query.dwl', {}, {'icp': SMALL, 'discoverRequest': dv({'profileId': 'default'})})
check('0.9.1 discover query: a small-company profile (200+ = 0 points) searches only up to 199 employees', 'estimated_employee_count <= 199' in q91['query'] and q91['used']['max_employees'] == 199)
check('0.9.1 discover query: a profile whose biggest band earns points has no upper limit', '<=' not in q0['query'] and q0['used']['max_employees'] is None)
TWO_WEAK = [{'signal': 'hiring_surge', 'status': 'detected', 'strength': 1}, {'signal': 'news_mentions', 'status': 'detected', 'strength': 1}, {'signal': 'funding', 'status': 'not_detected', 'strength': 0}]
check('0.9.1 brief verdict: careers pages + being in the news (two weak signals) is NOT hot -> Good fit, wait', brief(72, 'B', TWO_WEAK)['label'] == 'Good fit, wait')
# ================= 0.9.3: colleges (name matching, education search, Clay's "Educational" type) =================
def uni(name, dom, extra=None): return dict({"clay_company_id": 900, "name": name, "domain": dom, "size": "10,001+", "country": "United States", "industry": "Higher Education", "type": "Educational"}, **(extra or {}))
hv = [uni("Harvard Medical School", "harvard.edu"), uni("Harvard University", "harvard.edu"), uni("Harvard Law School", "harvard.edu")]
pkH = run('clay-pick-match.dwl', {"data": hv, "has_more": False}, dict(vc, lookupDomain='harvard.edu'))
check('0.9.3 match: "Harvard University" fits harvard.edu (school sub-units do not)', pkH['clearMatch'] is True and run('clay-company-response.dwl', {"data": hv}, dict(vc, lookupDomain='harvard.edu'))['name'] == 'Harvard University')
asu = [uni("Ira A. Fulton Schools of Engineering at Arizona State University", "asu.edu"), uni("Arizona State University", "asu.edu"), uni("Thunderbird School of Global Management", "asu.edu")]
check('0.9.3 match: initials fit (asu.edu -> Arizona State University; mit.edu -> Massachusetts Institute of Technology)', run('clay-company-response.dwl', {"data": asu}, dict(vc, lookupDomain='asu.edu'))['name'] == 'Arizona State University' and run('clay-pick-match.dwl', {"data": [uni("Massachusetts Institute of Technology", "mit.edu")], "has_more": False}, dict(vc, lookupDomain='mit.edu'))['clearMatch'] is True)
check('0.9.3 match: still no match for an unrelated name on the domain', run('clay-pick-match.dwl', {"data": [uni("Thunderbird School of Global Management", "asu.edu")], "has_more": False}, dict(vc, lookupDomain='asu.edu'))['clearMatch'] is False)
icp_edu = {"name": "Edu", "criteria": [
  {"id": "industry", "field": "industry", "type": "keyword_groups", "weight": 50, "groups": [{"points": 50, "keywords": ["education"]}, {"points": 20, "keywords": ["universities"]}]},
  {"id": "company_type", "field": "type", "type": "value_list", "weight": 50, "groups": [{"points": 50, "values": ["college", "university", "school"]}]}]}
qE = run('discover-clay-query.dwl', {}, {'icp': icp_edu, 'discoverRequest': dv({'profileId': 'edu'}), 'aiIndustries': ['Higher Education', 'Primary and Secondary Education', 'E-Learning Providers']})
check('0.9.3 search: aiIndustries education names appear in Clay query', 'Higher Education' in qE['used']['industries'] and 'industry = "Higher Education"' in qE['query'])
sE = run('icp-score.dwl', uni("Arizona State University", "asu.edu"), {'icp': icp_edu})
check('0.9.3 score: type "college/university/school" in a profile matches Clay\'s "Educational"', sE['score'] == 100 and [b['points'] for b in sE['breakdown']] == [50, 50])
# ================= Phase 2 — Decision model (AC-008–014) =================
# Helpers: build a minimal ICP score object, signals summary, and call each DW file.
def icp_score(tier, data_coverage):
    scores = {'A': 85, 'B': 65, 'C': 45, 'D': 20}
    return {'score': scores[tier], 'tier': tier, 'data_coverage': data_coverage, 'missing_data': []}
def sig_summary(total_strength):
    return {'total_strength': total_strength, 'detected_count': 1 if total_strength > 0 else 0, 'top_signals': []}
def readings(icp, summary, status, rel_type, evidence_against=None):
    return run('decision-readings.dwl', {
        'icpScore': icp, 'signalsSummary': summary, 'signalsStatus': status,
        'relationship': {'type': rel_type}, 'evidenceAgainst': evidence_against or []
    }, {})
def action(fit, timing, coverage, rel, ea=None, owner=None):
    return run('decision-action.dwl', {
        'fit': fit, 'timing': timing, 'coverage': coverage,
        'relationship': rel, 'evidence_against': ea or []
    }, {'owner': owner})
def flip(fit, timing, coverage, rel, ea, current_action, owner=None):
    return run('decision-flip.dwl', {
        'readings': {'fit': fit, 'timing': timing, 'coverage': coverage, 'relationship': rel, 'evidence_against': ea},
        'action': current_action
    }, {'owner': owner})

# -- AC-009: Fit mapping --
check('decision fit: tier A', readings(icp_score('A', 80), sig_summary(0), 'ran', 'none')['fit'] == 'strong')
check('decision fit: tier B', readings(icp_score('B', 80), sig_summary(0), 'ran', 'none')['fit'] == 'mid')
check('decision fit: tier C', readings(icp_score('C', 80), sig_summary(0), 'ran', 'none')['fit'] == 'weak')
check('decision fit: tier D', readings(icp_score('D', 80), sig_summary(0), 'ran', 'none')['fit'] == 'weak')
check('decision fit: unknown', readings(icp_score('A', 35), sig_summary(0), 'ran', 'none')['fit'] == 'unknown')

# -- AC-010: Timing mapping --
check('decision timing: hot', readings(icp_score('A', 80), sig_summary(7), 'ran', 'none')['timing'] == 'hot')
check('decision timing: warm', readings(icp_score('A', 80), sig_summary(4), 'ran', 'none')['timing'] == 'warm')
check('decision timing: none-weak', readings(icp_score('A', 80), sig_summary(1), 'ran', 'none')['timing'] == 'none')
check('decision timing: none-zero', readings(icp_score('A', 80), sig_summary(0), 'ran', 'none')['timing'] == 'none')
check('decision timing: unknown', readings(icp_score('A', 80), sig_summary(0), 'not_configured', 'none')['timing'] == 'unknown')

# -- AC-011: Coverage mapping --
check('decision coverage: sufficient-60', readings(icp_score('A', 60), sig_summary(0), 'ran', 'none')['coverage'] == 'sufficient')
check('decision coverage: thin-59', readings(icp_score('A', 59), sig_summary(0), 'ran', 'none')['coverage'] == 'thin')
check('decision coverage: sufficient-100', readings(icp_score('A', 100), sig_summary(0), 'ran', 'none')['coverage'] == 'sufficient')
check('decision coverage: thin-0', readings(icp_score('A', 0), sig_summary(0), 'ran', 'none')['coverage'] == 'thin')

# -- AC-008: Output structure (exactly 5 keys) --
r008 = readings(icp_score('A', 80), sig_summary(7), 'ran', 'none')
check('decision readings: output structure', sorted(r008.keys()) == ['coverage', 'evidence_against', 'fit', 'relationship', 'timing'])

# -- AC-012: Six action rules in declared order --
check('decision rules: rule-1 hand to owner', action('strong', 'hot', 'sufficient', 'owned_and_active', [], 'Alice')['action'] == 'hand_to_owner')
check('decision rules: rule-1 reason contains owner', 'Alice' in action('strong', 'hot', 'sufficient', 'owned_and_active', [], 'Alice')['reason'])
check('decision rules: rule-2 opted-out', action('strong', 'hot', 'sufficient', 'opted_out')['action'] == 'skip')
check('decision rules: rule-2 disqualifier', action('strong', 'hot', 'sufficient', 'none', [{'type': 'disqualifier_hit', 'detail': 'incumbent contract'}])['action'] == 'skip')
check('decision rules: rule-3 coverage thin', action('strong', 'hot', 'thin', 'none', [])['action'] == 'research')
check('decision rules: rule-4 contact', action('strong', 'hot', 'sufficient', 'none', [])['action'] == 'contact')
check('decision rules: rule-5 watch', action('mid', 'warm', 'sufficient', 'none', [])['action'] == 'watch')
check('decision rules: rule-6 skip', action('weak', 'none', 'sufficient', 'none', [])['action'] == 'skip')
# Rule ordering guard: rule 1 must beat rule 4 when both could apply.
check('decision rules: rule-1 beats rule-4', action('strong', 'hot', 'sufficient', 'customer', [])['action'] == 'hand_to_owner')

# -- AC-013: Flip computation --
# Harbor & Pine (contact): flipping relationship -> owned_and_active must appear as hand_to_owner.
hp_flips = flip('strong', 'hot', 'sufficient', 'none', [], 'contact')
check('decision flip: hand-to-owner flip listed', any(f['assumption'] == 'relationship' and f['resulting_action'] == 'hand_to_owner' for f in hp_flips))
# Watch case (fit strong, timing warm): flipping timing -> hot changes action to contact.
watch_flips = flip('strong', 'warm', 'sufficient', 'none', [], 'watch')
check('decision flip: timing flip watch->contact', any(f['assumption'] == 'timing' and f['resulting_action'] == 'contact' for f in watch_flips))
# Fit already strong with contact: flipping fit -> strong produces no change, so not listed.
check('decision flip: no-change for fit already strong', not any(f['assumption'] == 'fit' for f in hp_flips))

# -- AC-014: Five anchor accounts on fixtures --
# Fixture data matches evals/fixtures/phase-2/*.yml exactly.
def run_fixture(icp, summary, status, rel_type, ea, owner=None):
    r = readings(icp, summary, status, rel_type, ea)
    return action(r['fit'], r['timing'], r['coverage'], r['relationship'], r['evidence_against'], owner)

# Case 1: Harbor & Pine -> contact
f1 = run_fixture(icp_score('A', 80), sig_summary(7), 'ran', 'none', [])
check('decision AC-014: Harbor & Pine -> contact', f1['action'] == 'contact')
check('decision AC-014: Harbor & Pine has reason', bool(f1.get('reason')))
# Case 2: Ridgeline Outdoor -> watch (stale_signal, timing none)
f2 = run_fixture(icp_score('A', 75), sig_summary(1), 'ran', 'none', [{'type': 'stale_signal', 'detail': '2-year-old repost'}])
check('decision AC-014: Ridgeline Outdoor -> watch', f2['action'] == 'watch')
# Case 3: Greenway Retail -> research (entity_ambiguity, coverage thin)
f3 = run_fixture(icp_score('B', 50), sig_summary(2), 'ran', 'none', [{'type': 'entity_ambiguity', 'detail': 'name matches two entities'}])
check('decision AC-014: Greenway Retail -> research', f3['action'] == 'research')
check('decision AC-014: Greenway NOT contact', f3['action'] != 'contact')
# Case 4: Meadowbrook -> hand_to_owner (owned_and_active)
f4 = run_fixture(icp_score('A', 90), sig_summary(6), 'ran', 'owned_and_active', [], 'Sarah Chen')
check('decision AC-014: Meadowbrook -> hand_to_owner', f4['action'] == 'hand_to_owner')
check('decision AC-014: Meadowbrook reason names owner', 'Sarah Chen' in f4['reason'])
# Case 5: Bayline Goods -> contact
f5 = run_fixture(icp_score('A', 85), sig_summary(8), 'ran', 'none', [])
check('decision AC-014: Bayline Goods -> contact', f5['action'] == 'contact')
check('decision AC-014: Bayline NOT skip', f5['action'] != 'skip')

# ================= Phase 2 — Entity/event checks (AC-015–021) =================
# Helpers: build a minimal signal dict and call signal-event-check.dwl.
def mk_signal(name, evidence, quote='', age_days=None, page_kind='news', status='detected'):
    s = {'signal': name, 'status': status, 'evidence': evidence, 'quote': quote, 'pageKind': page_kind}
    if age_days is not None:
        s['age_days'] = age_days
    return s

def signal_check(signals, account_domain='', account_name='', account_country=''):
    result = run('signal-event-check.dwl',
                 {'signals': signals, 'summary': {}},
                 {'account': {'domain': account_domain, 'name': account_name, 'country': account_country}})
    return result.get('evidence_against', [])

# -- AC-015: Entity name check --
# Passage with no reference to account domain root or name word -> entity_ambiguity.
ea015_mismatch = signal_check(
    [mk_signal('news_mentions', 'Widgets Corp announces expansion of its network to new markets', age_days=10)],
    account_domain='greenway.com', account_name='Greenway Retail', account_country='United States')
check('signal check: entity name mismatch', any(e['type'] == 'entity_ambiguity' for e in ea015_mismatch))
# Passage containing the domain root -> no entity_ambiguity.
ea015_match = signal_check(
    [mk_signal('news_mentions', 'Greenway Retail opens new locations in the northeast region', age_days=10)],
    account_domain='greenway.com', account_name='Greenway Retail', account_country='United States')
check('signal check: entity name match', not any(e['type'] == 'entity_ambiguity' for e in ea015_match))

# -- AC-016: Franchise keyword check --
# Passage contains franchise keyword -> franchise_authority; entity name also present so entity check passes.
ea016_hit = signal_check(
    [mk_signal('news_mentions', 'Harbor Pine expanding with franchisee-owned locations in the midwest', age_days=10)],
    account_domain='harbor.com', account_name='Harbor Pine', account_country='United States')
check('signal check: franchise keyword detected', any(e['type'] == 'franchise_authority' for e in ea016_hit))
# Passage with no franchise keywords -> no franchise_authority.
ea016_miss = signal_check(
    [mk_signal('news_mentions', 'Harbor Pine expanding with company-owned locations in the midwest', age_days=10)],
    account_domain='harbor.com', account_name='Harbor Pine', account_country='United States')
check('signal check: no franchise keyword', not any(e['type'] == 'franchise_authority' for e in ea016_miss))

# -- AC-017: Location mismatch check --
# US account; passage names "british" with no mention of United States -> entity_ambiguity.
ea017_mismatch = signal_check(
    [mk_signal('news_mentions', 'British retailer expands its network of stores to new locations', age_days=10)],
    account_domain='greenway.com', account_name='Greenway Retail', account_country='United States')
check('signal check: location mismatch', any(e['type'] == 'entity_ambiguity' and 'location mismatch' in e.get('detail', '') for e in ea017_mismatch))
# Expansion context: both countries in passage -> no flag.
ea017_expansion = signal_check(
    [mk_signal('news_mentions', 'British retailer expands its United States operations to new locations', age_days=10)],
    account_domain='greenway.com', account_name='Greenway Retail', account_country='United States')
check('signal check: expansion mention no flag', not any(e.get('detail', '').startswith('location mismatch') for e in ea017_expansion))
# Unknown country (empty string) -> no flag.
ea017_no_country = signal_check(
    [mk_signal('news_mentions', 'British retailer expands its network of stores to new locations', age_days=10)],
    account_domain='greenway.com', account_name='Greenway Retail', account_country='')
check('signal check: unknown country no flag', not any(e.get('detail', '').startswith('location mismatch') for e in ea017_no_country))

# -- AC-018: Stale publication check --
# (a) News signal with age_days > 180 -> stale_signal.
ea018_age_news = signal_check(
    [mk_signal('news_mentions', 'Ridgeline Outdoor expands store count', age_days=200)],
    account_domain='ridgeline.com', account_name='Ridgeline Outdoor', account_country='United States')
check('signal check: stale age news', any(e['type'] == 'stale_signal' for e in ea018_age_news))
# (b) Hiring signal from own career page with age_days > 180 -> stale_signal.
ea018_own_site = signal_check(
    [mk_signal('hiring_surge', 'Ridgeline Outdoor is hiring retail associates', age_days=200, page_kind='own site')],
    account_domain='ridgeline.com', account_name='Ridgeline Outdoor', account_country='United States')
check('signal check: stale own-site hiring', any(e['type'] == 'stale_signal' for e in ea018_own_site))
# (c) Repost keyword in passage -> stale_signal (regardless of age).
ea018_repost = signal_check(
    [mk_signal('news_mentions', 'Ridgeline Outdoor expansion — originally published in 2022', age_days=30)],
    account_domain='ridgeline.com', account_name='Ridgeline Outdoor', account_country='United States')
check('signal check: repost keyword', any(e['type'] == 'stale_signal' for e in ea018_repost))
# (d) Undated news signal (age_days absent) -> stale_signal.
ea018_undated = signal_check(
    [mk_signal('news_mentions', 'Ridgeline Outdoor opens new locations')],
    account_domain='ridgeline.com', account_name='Ridgeline Outdoor', account_country='United States')
check('signal check: undated news signal', any(e['type'] == 'stale_signal' for e in ea018_undated))
# Job-board hiring listing with age_days > 730 -> no stale flag (live by nature).
ea018_job_board = signal_check(
    [mk_signal('hiring_surge', 'Ridgeline Outdoor retail associate openings', age_days=730, page_kind='job posting')],
    account_domain='ridgeline.com', account_name='Ridgeline Outdoor', account_country='United States')
check('signal check: job-board hiring no stale flag', not any(e['type'] == 'stale_signal' for e in ea018_job_board))

# -- AC-019: Syndication dedup --
# Two signals with >70% word overlap -> second marked syndicated_copy.
dup_passage = 'Harbor Pine expands new retail locations across southeast markets'
ea019_dup = signal_check(
    [mk_signal('news_mentions', dup_passage, age_days=10),
     mk_signal('news_mentions', dup_passage + ' for regional growth', age_days=10)],
    account_domain='harbor.com', account_name='Harbor Pine', account_country='United States')
check('signal check: syndicated copies deduped', any(e['type'] == 'syndicated_copy' for e in ea019_dup))
# Two signals with no word overlap -> no syndicated_copy.
ea019_distinct = signal_check(
    [mk_signal('news_mentions', 'Harbor Pine expands retail locations southeast markets', age_days=10),
     mk_signal('news_mentions', 'Company acquires manufacturing facility northern region next year', age_days=10)],
    account_domain='harbor.com', account_name='Harbor Pine', account_country='United States')
check('signal check: distinct titles kept', not any(e['type'] == 'syndicated_copy' for e in ea019_distinct))

# -- AC-020: Harbor & Pine auto-research (full pipeline) --
# Franchise keyword auto-detected -> evidence_against -> action = research (no manual evidenceAgainst needed).
hp_signals = [mk_signal('news_mentions', 'Harbor Pine expanding with franchisee-owned locations in the midwest', age_days=10)]
hp_ea = signal_check(hp_signals, account_domain='harborandpine.com', account_name='Harbor Pine', account_country='United States')
hp_result = run_fixture(icp_score('A', 80), sig_summary(7), 'ran', 'none', hp_ea)
check('signal check: Harbor & Pine auto-research', hp_result['action'] == 'research')

# -- AC-021: Ridgeline auto-watch (full pipeline) --
# Stale signal auto-detected -> evidence_against -> action = watch (no manual evidenceAgainst needed).
rl_signals = [mk_signal('news_mentions', 'Ridgeline Outdoor expands store count', age_days=730)]
rl_ea = signal_check(rl_signals, account_domain='ridgeline.com', account_name='Ridgeline Outdoor', account_country='United States')
rl_result = run_fixture(icp_score('A', 75), sig_summary(1), 'ran', 'none', rl_ea)
check('signal check: Ridgeline auto-watch', rl_result['action'] == 'watch')

# ================= Phase 2 — Disqualifiers and trigger hypotheses (AC-022–025) =================
# Minimal YAML loader (no PyYAML dependency) for config/sellers/*.yml.
# Handles: top-level keys, string list items, and {key: val, key2: val2} object list items.
def load_yaml(path):
    result = {}
    key = None; items = []; obj = None
    for raw in open(path):
        line = raw.rstrip()
        if not line.strip() or line.strip().startswith('#'):
            continue
        indent = len(line) - len(line.lstrip())
        s = line.strip()
        if indent == 0 and s.endswith(':'):
            if obj is not None: items.append(obj); obj = None
            if key is not None: result[key] = items
            key = s[:-1]; items = []
        elif s.startswith('- '):
            if obj is not None: items.append(obj); obj = None
            rest = s[2:].strip()
            m = re.match(r'^(\w+):\s*(.+)$', rest)
            if m: obj = {m.group(1): m.group(2).strip('"')}
            else: items.append(rest.strip('"\''))
        elif obj is not None:
            m = re.match(r'^(\w+):\s*(.+)$', s)
            if m: obj[m.group(1)] = m.group(2).strip('"')
    if obj is not None: items.append(obj)
    if key is not None: result[key] = items
    return result

def load_seller(name):
    return load_yaml(os.path.join(REPO, 'config', 'sellers', f'{name}.yml'))

def disqualifier_check(signals, seller):
    result = run('signal-disqualifier-check.dwl',
                 {'signals': signals, 'summary': {}},
                 {'seller': seller})
    return result

# -- AC-022: Seller config shape --
stockwise = load_seller('stockwise')
check('signal check: seller config loads',
      bool(stockwise.get('disqualifiers')) and
      any(t.get('signal') == 'news_mentions' for t in stockwise.get('triggers', [])) and
      any(t.get('signal') == 'hiring_surge' for t in stockwise.get('triggers', [])))

# -- AC-023: Disqualifier keyword check --
dc_hit = disqualifier_check(
    [mk_signal('news_mentions', 'Clearfield Tools announces layoffs amid restructuring efforts', age_days=5)],
    stockwise)
check('signal check: disqualifier keyword detected', any(e['type'] == 'disqualifier_hit' for e in dc_hit['evidence_against']))

dc_miss = disqualifier_check(
    [mk_signal('news_mentions', 'Clearfield Tools opens new distribution center in the midwest', age_days=5)],
    stockwise)
check('signal check: no disqualifier keyword', not any(e['type'] == 'disqualifier_hit' for e in dc_miss['evidence_against']))

# -- AC-024: Full pipeline disqualifier skip --
cf_signals = [mk_signal('news_mentions', 'Clearfield Tools announces layoffs amid restructuring efforts', age_days=5)]
cf_dc = disqualifier_check(cf_signals, stockwise)
cf_result = run_fixture(icp_score('A', 80), sig_summary(7), 'ran', 'none', cf_dc['evidence_against'])
check('signal check: Clearfield Tools disqualifier skip', cf_result['action'] == 'skip')

# -- AC-025: Trigger hypothesis match --
th_result = disqualifier_check(
    [mk_signal('news_mentions', 'Harbor Pine expanding new locations in the midwest', age_days=5)],
    stockwise)
check('signal check: trigger hypothesis matched',
      any(t.get('signal') == 'news_mentions' for t in th_result.get('matched_triggers', [])))

# -- AC-026: no built-in default ICP profile --
# The decision lives in the Mule flow (icp.xml), so these checks read that file; the scripts are run directly.
xml26 = open(REPO + '/aria-mule/src/main/mule/icp.xml').read()
check('AC-026-01: no profile -> 400 ICP_REQUIRED in the flow', "status: 400, error: 'ICP_REQUIRED'" in xml26)
check('AC-026-02: the built-in profile branch is gone from the flow', 'vars.profileCheck.isDefault' not in xml26)
check('AC-026-03: unknown profile -> 404 ICP_PROFILE_NOT_FOUND in the flow', "status: 404, error: 'ICP_PROFILE_NOT_FOUND'" in xml26)
check('AC-026-04: icp.json is not loaded as a profile or fallback', 'dw/icp-load.dwl' not in xml26 and 'classpath://icp.json' not in xml26)
for old in ['default', 'likely-mulesoft-buyer']:
    p05 = run('icp-profile-name.dwl', {}, {'profileName': old})
    check(f'AC-026-05: "{old}" is an ordinary, valid name', p05['ok'] is True and p05['isDefault'] is False)
pl26 = run('icp-profiles-list.dwl', {}, {'savedList': [], 'icpDefault': ICP, 'maxProfiles': 20})
check('AC-026-04: profiles list has no built-in entry', 'default' not in pl26)

# ================= Phase 4: Outreach lifecycle =================

# AC-040 / AC-041: outreach-hash — sha256(subject + "\n" + body, UTF-8, hex)
h1 = run('outreach-hash.dwl', {'subject': 'Hello world', 'body': 'Test body'}, {})
check('AC-040: outreach-hash: returns 64-char lowercase hex', len(h1['hash']) == 64 and h1['hash'] == h1['hash'].lower())
h2 = run('outreach-hash.dwl', {'subject': 'Hello world', 'body': 'Test body'}, {})
check('AC-040: outreach-hash: same input → same hash', h1['hash'] == h2['hash'])
h3 = run('outreach-hash.dwl', {'subject': 'Hello world', 'body': 'Different body'}, {})
check('AC-040: outreach-hash: different body → different hash', h1['hash'] != h3['hash'])
h4 = run('outreach-hash.dwl', {'subject': '  Hello world  ', 'body': '  Test body  '}, {})
check('AC-041: outreach-hash: whitespace-padded input → same hash as trimmed', h1['hash'] == h4['hash'])
check('AC-040: outreach-hash: subject_trimmed and body_trimmed returned', h1['subject_trimmed'] == 'Hello world' and h1['body_trimmed'] == 'Test body')

# AC-040 / AC-041: outreach-epoch — epoch assignment and change detection
e_new = run('outreach-epoch.dwl', {'newSubject': 'Sub', 'newBody': 'Body', 'newRecipient': 'a@b.com'}, {})
check('AC-040: outreach-epoch: first draft (no existing) → changed=true, epoch=1', e_new['changed'] is True and e_new['epoch'] == 1)
e_same = run('outreach-epoch.dwl', {'newSubject': 'Sub', 'newBody': 'Body', 'newRecipient': 'a@b.com', 'existingSubject': 'Sub', 'existingBody': 'Body', 'existingRecipient': 'a@b.com', 'existingEpoch': 1}, {})
check('AC-041: outreach-epoch: identical content → changed=false, epoch unchanged', e_same['changed'] is False and e_same['epoch'] == 1)
e_ws = run('outreach-epoch.dwl', {'newSubject': '  Sub  ', 'newBody': 'Body', 'newRecipient': 'a@b.com', 'existingSubject': 'Sub', 'existingBody': 'Body', 'existingRecipient': 'a@b.com', 'existingEpoch': 1}, {})
check('AC-041: outreach-epoch: whitespace-only change → changed=false, no epoch bump', e_ws['changed'] is False and e_ws['epoch'] == 1)
e_body = run('outreach-epoch.dwl', {'newSubject': 'Sub', 'newBody': 'New body', 'newRecipient': 'a@b.com', 'existingSubject': 'Sub', 'existingBody': 'Body', 'existingRecipient': 'a@b.com', 'existingEpoch': 1}, {})
check('AC-041: outreach-epoch: body change → changed=true, epoch bumped to 2', e_body['changed'] is True and e_body['epoch'] == 2)
e_rcpt = run('outreach-epoch.dwl', {'newSubject': 'Sub', 'newBody': 'Body', 'newRecipient': 'new@b.com', 'existingSubject': 'Sub', 'existingBody': 'Body', 'existingRecipient': 'a@b.com', 'existingEpoch': 3}, {})
check('AC-041: outreach-epoch: recipient change → changed=true, epoch bumped to 4', e_rcpt['changed'] is True and e_rcpt['epoch'] == 4)

# AC-048: outreach-dispatch-validate — allowlist check
dv_ok = run('outreach-dispatch-validate.dwl', {'recipient': 'inbox1@gmail.com'}, {'outreachTestInboxes': 'inbox1@gmail.com, inbox2@gmail.com'})
check('AC-048: dispatch-validate: address in allowlist → ok=true', dv_ok['ok'] is True)
dv_ok2 = run('outreach-dispatch-validate.dwl', {'recipient': 'inbox2@gmail.com'}, {'outreachTestInboxes': 'inbox1@gmail.com, inbox2@gmail.com'})
check('AC-048: dispatch-validate: second inbox in allowlist → ok=true', dv_ok2['ok'] is True)
dv_bad = run('outreach-dispatch-validate.dwl', {'recipient': 'real@prospect.com'}, {'outreachTestInboxes': 'inbox1@gmail.com, inbox2@gmail.com'})
check('AC-048: dispatch-validate: address not in allowlist → ok=false, RECIPIENT_NOT_ALLOWED', dv_bad['ok'] is False and dv_bad['error'] == 'RECIPIENT_NOT_ALLOWED')
check('AC-048: dispatch-validate: error exposes domain only, not full address', dv_bad.get('recipient_domain') == 'prospect.com' and 'real' not in str(dv_bad))
dv_empty = run('outreach-dispatch-validate.dwl', {'recipient': 'inbox1@gmail.com'}, {'outreachTestInboxes': ''})
check('AC-048: dispatch-validate: empty allowlist blocks everything', dv_empty['ok'] is False)
dv_ws = run('outreach-dispatch-validate.dwl', {'recipient': '  inbox1@gmail.com  '}, {'outreachTestInboxes': 'inbox1@gmail.com'})
check('AC-048: dispatch-validate: whitespace in recipient is trimmed', dv_ws['ok'] is True)
# AC-190: demo test inbox is accepted; a real prospect address is blocked.
DEMO_INBOX = 'muhammadbadullahdulli1234@gmail.com'
dv_demo = run('outreach-dispatch-validate.dwl', {'recipient': DEMO_INBOX}, {'outreachTestInboxes': DEMO_INBOX})
check('AC-190: demo test inbox accepted by dispatch allowlist', dv_demo['ok'] is True)
dv_demo_blocked = run('outreach-dispatch-validate.dwl', {'recipient': 'founder@realdeal.io'}, {'outreachTestInboxes': DEMO_INBOX})
check('AC-190: non-test address blocked when only demo inbox is in allowlist', dv_demo_blocked['ok'] is False and dv_demo_blocked['error'] == 'RECIPIENT_NOT_ALLOWED')

# AC-064/065: account-create-save-result — HTTP reply builder
def acs(sf_result, records, sf_base_url='https://aria-dev.my.salesforce.com'):
    return run('account-create-save-result.dwl', sf_result,
               {'accountCreateRecords': records, 'sfBaseUrl': sf_base_url})

# AC-064: successful create — connector returns id.
asr_create = acs({'items': [{'id': '001xx000001abc', 'successful': True, 'errors': []}]},
                 {'accountAction': 'create', 'existingId': None})
check('AC-064: create success -> status 200', asr_create['status'] == 200)
asr_create_body = json.loads(asr_create['body'])
check('AC-064: create body has action=created, account_id, url', asr_create_body['action'] == 'create' and asr_create_body['account_id'] == '001xx000001abc' and '001xx000001abc' in asr_create_body['url'])
check('AC-064: url is sfBaseUrl + "/" + account_id', asr_create_body['url'] == 'https://aria-dev.my.salesforce.com/001xx000001abc')
check('AC-064: correlation_id present', asr_create_body['correlation_id'] == 'cid-test')

# AC-064: successful update — connector may not return id; falls back to existingId.
asr_update = acs({'items': [{'id': None, 'successful': True, 'errors': []}]},
                 {'accountAction': 'update', 'existingId': '001xx000002xyz'})
check('AC-064: update success -> status 200', asr_update['status'] == 200)
asr_update_body = json.loads(asr_update['body'])
check('AC-064: update uses existingId when connector returns no id', asr_update_body['account_id'] == '001xx000002xyz' and asr_update_body['action'] == 'update')
check('AC-064: update url built from existingId', asr_update_body['url'] == 'https://aria-dev.my.salesforce.com/001xx000002xyz')

# AC-065: save failed — successful:false with SF error message.
asr_fail = acs({'items': [{'id': None, 'successful': False, 'errors': [{'message': 'Insufficient permissions', 'statusCode': 'INSUFFICIENT_ACCESS'}]}]},
               {'accountAction': 'create', 'existingId': None})
check('AC-065: save failed -> status 502', asr_fail['status'] == 502)
asr_fail_body = json.loads(asr_fail['body'])
check('AC-065: save failed body has error=SALESFORCE_SAVE_FAILED and SF message', asr_fail_body['error'] == 'SALESFORCE_SAVE_FAILED' and asr_fail_body['message'] == 'Insufficient permissions')
check('AC-065: save failed body has correlation_id', asr_fail_body.get('correlation_id') == 'cid-test')

# AC-065: save failed with top-level successful field (alternate connector shape).
asr_fail2 = acs({'successful': False, 'errors': [{'message': 'Required field missing'}]},
                {'accountAction': 'create', 'existingId': None})
check('AC-065: top-level successful:false -> 502 SALESFORCE_SAVE_FAILED', asr_fail2['status'] == 502 and json.loads(asr_fail2['body'])['error'] == 'SALESFORCE_SAVE_FAILED')

# AC-064: account_id is never null on success (guard: ok=true but id missing → 502, not 200 with null id).
asr_no_id = acs({'items': [{'id': None, 'successful': True, 'errors': []}]},
                {'accountAction': 'create', 'existingId': None})
check('AC-064: ok=true but no id anywhere -> 502 (never return account_id:null)', asr_no_id['status'] == 502)

# AC-064: trailing slash on sfBaseUrl is stripped.
asr_slash = acs({'items': [{'id': '001zzz', 'successful': True, 'errors': []}]},
                {'accountAction': 'create', 'existingId': None},
                sf_base_url='https://aria-dev.my.salesforce.com/')
check('AC-064: trailing slash on sfBaseUrl stripped -> clean url', json.loads(asr_slash['body'])['url'] == 'https://aria-dev.my.salesforce.com/001zzz')

# AC-062/063: account-create-records — idempotent upsert payload builder
def acr(request, matches):
    return run('account-create-records.dwl', {}, {'accountCreateRequest': request, 'accountMatches': matches})

# AC-062: exact match → update with Id only, no field overwrites.
acr_update = acr({'domain': 'stripe.com', 'company': 'Stripe', 'score': 85, 'tier': 'A'},
                 [{'Id': '001xx000001', 'Website': 'https://www.stripe.com/about'},
                  {'Id': '001xx000002', 'Website': 'stripe.com'}])
check('AC-062: exact match -> accountAction=update', acr_update['accountAction'] == 'update')
check('AC-062: update payload contains only Id (no Name or Description overwrite)', list(acr_update['account'].keys()) == ['Id'] and acr_update['account']['Id'] == '001xx000001')
check('AC-062: existingId is the first exact match', acr_update['existingId'] == '001xx000001')
check('AC-062: duplicates count equals number of exact matches', acr_update['duplicates'] == 2)

# AC-062: LIKE hit that is not an exact match → create (substring-only match discarded).
acr_notexact = acr({'domain': 'stripe.com', 'company': 'Stripe', 'score': None, 'tier': None},
                   [{'Id': '001xx999', 'Website': 'notstripe.com'}])
check('AC-062: substring-only LIKE match discarded -> accountAction=create', acr_notexact['accountAction'] == 'create')

# AC-063: no matches → create with all fields.
acr_create = acr({'domain': 'acme.io', 'company': 'Acme Corp', 'score': 72, 'tier': 'B'},
                 [])
check('AC-063: no match -> accountAction=create', acr_create['accountAction'] == 'create')
check('AC-063: create payload has Name=company, Website=domain, Rating=Cold', acr_create['account']['Name'] == 'Acme Corp' and acr_create['account']['Website'] == 'acme.io' and acr_create['account']['Rating'] == 'Cold')
check('AC-063: description contains date, score and tier', 'ARIA discover' in acr_create['account']['Description'] and 'score: 72' in acr_create['account']['Description'] and 'tier: B' in acr_create['account']['Description'])
check('AC-063: existingId is null and duplicates is 0', acr_create['existingId'] is None and acr_create['duplicates'] == 0)

# AC-063: null score and tier fall back to "unknown" in description.
acr_nulls = acr({'domain': 'acme.io', 'company': 'Acme Corp', 'score': None, 'tier': None}, [])
check('AC-063: null score and tier -> "unknown" in description', 'score: unknown' in acr_nulls['account']['Description'] and 'tier: unknown' in acr_nulls['account']['Description'])

# AC-062: www-prefixed Website in Salesforce matches bare domain in request.
acr_www = acr({'domain': 'example.com', 'company': 'Example', 'score': None, 'tier': None},
              [{'Id': '001abc', 'Website': 'https://www.example.com'}])
check('AC-062: www-prefixed SF Website matches bare domain request -> update', acr_www['accountAction'] == 'update' and acr_www['existingId'] == '001abc')

# AC-062: empty matches list → create.
acr_empty = acr({'domain': 'brand-new.io', 'company': 'Brand New', 'score': 50, 'tier': 'C'}, [])
check('AC-062/063: empty SF result -> create', acr_empty['accountAction'] == 'create' and acr_empty['duplicates'] == 0)

# AC-060: account-create-validate — POST /api/v1/account/create body validation
acv = lambda body, ext='json': run('account-create-validate.dwl', body, {}, ext=ext)
# Non-JSON content type.
check('AC-060: account-create-validate: non-JSON body -> error', acv('oops', ext='txt')['ok'] is False)
# Body not an object.
check('AC-060: account-create-validate: array body -> error', acv([])['ok'] is False)
# Missing domain.
check('AC-060: account-create-validate: missing domain -> error', acv({'company': 'Stripe'})['ok'] is False)
# Bare IP address is not a domain.
check('AC-060: account-create-validate: IP address domain -> error', acv({'domain': '192.168.1.1', 'company': 'Stripe'})['ok'] is False)
# Single-label (no dot) is not a domain.
check('AC-060: account-create-validate: single-label domain -> error', acv({'domain': 'localhost', 'company': 'Stripe'})['ok'] is False)
# Domain with scheme, www and path is tidied to bare domain.
acv_ok = acv({'domain': 'HTTPS://WWW.Stripe.com/pricing', 'company': 'Stripe'})
check('AC-060: account-create-validate: domain tidied to stripe.com', acv_ok.get('ok') is True and acv_ok.get('domain') == 'stripe.com')
# Missing company.
check('AC-060: account-create-validate: missing company -> error', acv({'domain': 'stripe.com'})['ok'] is False)
# Blank company.
check('AC-060: account-create-validate: blank company -> error', acv({'domain': 'stripe.com', 'company': '   '})['ok'] is False)
# Company at exactly 255 chars is ok.
acv_255 = acv({'domain': 'stripe.com', 'company': 'A' * 255})
check('AC-060: account-create-validate: company 255 chars -> ok', acv_255.get('ok') is True)
# Company at 256 chars is rejected.
check('AC-060: account-create-validate: company 256 chars -> error', acv({'domain': 'stripe.com', 'company': 'A' * 256})['ok'] is False)
# score as a string is rejected.
check('AC-060: account-create-validate: score as string -> error', acv({'domain': 'stripe.com', 'company': 'Stripe', 'score': '85'})['ok'] is False)
# tier too long (4 chars) is rejected.
check('AC-060: account-create-validate: tier 4 chars -> error', acv({'domain': 'stripe.com', 'company': 'Stripe', 'tier': 'GOLD'})['ok'] is False)
# Valid minimal body (no score, no tier).
acv_min = acv({'domain': 'stripe.com', 'company': 'Stripe'})
check('AC-060: account-create-validate: minimal valid body -> ok, score null, tier null', acv_min.get('ok') is True and acv_min.get('score') is None and acv_min.get('tier') is None)
# Valid full body with score and tier.
acv_full = acv({'domain': 'acme.io', 'company': 'Acme Corp', 'score': 72, 'tier': 'b'})
check('AC-060: account-create-validate: full valid body -> ok, tier upper-cased', acv_full.get('ok') is True and acv_full.get('domain') == 'acme.io' and acv_full.get('score') == 72 and acv_full.get('tier') == 'B')
# Null score and null tier are accepted.
acv_nulls = acv({'domain': 'acme.io', 'company': 'Acme Corp', 'score': None, 'tier': None})
check('AC-060: account-create-validate: explicit null score and tier -> ok', acv_nulls.get('ok') is True and acv_nulls.get('score') is None and acv_nulls.get('tier') is None)
# Sub-domain is valid.
check('AC-060: account-create-validate: sub-domain ok', acv({'domain': 'shop.example.co.uk', 'company': 'Example'}).get('ok') is True)

# AC-068: inbound-extract — domain extraction from sender email
ie = lambda body, ext='json': run('inbound-extract.dwl', body, {}, ext=ext)
# Valid email: upper-case address tidied to lower-case domain.
ie_ok = ie({'sender_email': 'John.Smith@HarborAndPine.com', 'message': 'Hi', 'received_at': '2026-11-23T10:00:00Z'})
check('AC-068: valid email -> ok=true, domain lower-cased', ie_ok.get('ok') is True and ie_ok.get('domain') == 'harborandpine.com')
check('AC-068: sender_email and received_at passed through', ie_ok.get('sender_email') == 'John.Smith@HarborAndPine.com' and ie_ok.get('received_at') == '2026-11-23T10:00:00Z')
check('AC-068: message passed through', ie_ok.get('message') == 'Hi')
# Subdomain preserved.
ie_sub = ie({'sender_email': 'john@mail.harborandpine.com', 'received_at': '2026-11-23T10:00:00Z'})
check('AC-068: subdomain preserved', ie_sub.get('ok') is True and ie_sub.get('domain') == 'mail.harborandpine.com')
# Missing @.
check('AC-068: no @ -> ok=false', ie({'sender_email': 'notanemail', 'received_at': '2026-11-23T10:00:00Z'}).get('ok') is False)
# Blank local part (@example.com).
check('AC-068: blank local part -> ok=false', ie({'sender_email': '@example.com', 'received_at': '2026-11-23T10:00:00Z'}).get('ok') is False)
# Blank domain part (john@).
check('AC-068: blank domain part -> ok=false', ie({'sender_email': 'john@', 'received_at': '2026-11-23T10:00:00Z'}).get('ok') is False)
# Missing sender_email.
check('AC-068: missing sender_email -> ok=false', ie({'received_at': '2026-11-23T10:00:00Z'}).get('ok') is False)
# Missing received_at.
check('AC-068: missing received_at -> ok=false', ie({'sender_email': 'john@example.com'}).get('ok') is False)
# Non-JSON body.
check('AC-068: non-JSON body -> ok=false', ie('oops', ext='txt').get('ok') is False)

# AC-069: inbound-match-result — confident vs ambiguous account match
# vars.inboundExtract.domain mirrors the live inbound.xml flow variable (bug fix: was inboundDomain).
def imr(domain, matches):
    return run('inbound-match-result.dwl', {}, {'inboundExtract': {'domain': domain, 'ok': True}, 'accountMatches': matches})
# Exactly 1 exact match → confident.
imr_conf = imr('harborandpine.com', [{'Id': '001aa', 'Name': 'Harbor & Pine', 'Website': 'https://www.harborandpine.com/about'}])
check('AC-069: 1 exact match -> confident', imr_conf.get('match') == 'confident' and imr_conf.get('account_id') == '001aa')
check('AC-069: account_name set', imr_conf.get('account_name') == 'Harbor & Pine')
# 0 exact matches → ambiguous no_account.
imr_none = imr('harborandpine.com', [])
check('AC-069: 0 matches -> ambiguous no_account', imr_none.get('match') == 'ambiguous' and imr_none.get('reason') == 'no_account')
# 2 exact matches → ambiguous multiple_accounts.
imr_multi = imr('stripe.com', [{'Id': '001x', 'Name': 'Stripe A', 'Website': 'stripe.com'}, {'Id': '001y', 'Name': 'Stripe B', 'Website': 'https://stripe.com'}])
check('AC-069: 2 exact matches -> ambiguous multiple_accounts', imr_multi.get('match') == 'ambiguous' and imr_multi.get('reason') == 'multiple_accounts' and imr_multi.get('count') == 2)
# LIKE hit but no exact match → ambiguous.
imr_sub = imr('stripe.com', [{'Id': '001z', 'Name': 'Not Stripe', 'Website': 'notstripe.com'}])
check('AC-069: LIKE hit without exact match -> ambiguous no_account', imr_sub.get('match') == 'ambiguous' and imr_sub.get('reason') == 'no_account')

# AC-070–073: inbound-hold-check — race path classification
def ihc(records):
    return run('inbound-hold-check.dwl', {}, {'outreachRecords': records})
# AC-070: Draft → hold.
ihc_draft = ihc([{'Id': 'o1', 'Status__c': 'Draft'}])
check('AC-070: Draft -> action=hold, in records_to_hold', ihc_draft['action'] == 'hold' and ihc_draft['records_to_hold'][0]['id'] == 'o1' and ihc_draft['records_after_send'] == [])
# AC-071: Approved → hold.
ihc_appr = ihc([{'Id': 'o2', 'Status__c': 'Approved'}])
check('AC-071: Approved -> action=hold', ihc_appr['action'] == 'hold' and ihc_appr['records_to_hold'][0]['status'] == 'Approved')
# AC-071: Draft + Approved both held.
ihc_both = ihc([{'Id': 'o1', 'Status__c': 'Draft'}, {'Id': 'o2', 'Status__c': 'Approved'}])
check('AC-071: Draft+Approved -> both in records_to_hold', ihc_both['action'] == 'hold' and len(ihc_both['records_to_hold']) == 2)
# AC-072: Dispatching → inbound_after_outbound.
ihc_disp = ihc([{'Id': 'o3', 'Status__c': 'Dispatching'}])
check('AC-072: Dispatching -> inbound_after_outbound', ihc_disp['action'] == 'inbound_after_outbound' and ihc_disp['records_after_send'][0]['id'] == 'o3' and ihc_disp['records_to_hold'] == [])
# AC-072: Delivered → inbound_after_outbound.
ihc_deliv = ihc([{'Id': 'o4', 'Status__c': 'Delivered'}])
check('AC-072: Delivered -> inbound_after_outbound', ihc_deliv['action'] == 'inbound_after_outbound')
# AC-072: Claimed → inbound_after_outbound (in-flight, concurrent-write race avoided).
ihc_claimed = ihc([{'Id': 'o5', 'Status__c': 'Claimed'}])
check('AC-072: Claimed -> inbound_after_outbound', ihc_claimed['action'] == 'inbound_after_outbound')
# AC-072: mixed Draft + Delivered → hold wins, each in correct list.
ihc_mix = ihc([{'Id': 'o1', 'Status__c': 'Draft'}, {'Id': 'o4', 'Status__c': 'Delivered'}])
check('AC-072: Draft+Delivered -> action=hold, Draft in to_hold, Delivered in after_send', ihc_mix['action'] == 'hold' and ihc_mix['records_to_hold'][0]['id'] == 'o1' and ihc_mix['records_after_send'][0]['id'] == 'o4')
# AC-073: Voided → none.
ihc_void = ihc([{'Id': 'o6', 'Status__c': 'Voided'}])
check('AC-073: Voided -> action=none', ihc_void['action'] == 'none' and ihc_void['records_to_hold'] == [] and ihc_void['records_after_send'] == [])
# AC-073: Replied → none.
check('AC-073: Replied -> action=none', ihc([{'Id': 'o7', 'Status__c': 'Replied'}])['action'] == 'none')
# AC-073: Failed → none.
check('AC-073: Failed -> action=none', ihc([{'Id': 'o8', 'Status__c': 'Failed'}])['action'] == 'none')
# AC-073: empty list → none.
check('AC-073: empty list -> action=none', ihc([])['action'] == 'none')

# AC-077: inbound-hold-response — HTTP 200 body builder
def ihr(match_result, hold_check, save_result):
    return run('inbound-hold-response.dwl', {}, {
        'inboundMatchResult': match_result,
        'inboundHoldCheck': hold_check,
        'inboundSave': save_result,
    })

# Confident match, hold action, two records held, inbound created.
ihr_hold = ihr(
    {'match': 'confident', 'account_id': '001aa'},
    {'action': 'hold', 'records_to_hold': [{'id': 'o1', 'status': 'Draft'}, {'id': 'o2', 'status': 'Approved'}], 'records_after_send': []},
    {'ok': True, 'id': 'a0Xxx000001'}
)
check('AC-077: hold response has correct match, action, held_count', ihr_hold['match'] == 'confident' and ihr_hold['action'] == 'hold' and ihr_hold['held_count'] == 2)
check('AC-077: hold response has account_id and inbound_id', ihr_hold['account_id'] == '001aa' and ihr_hold['inbound_id'] == 'a0Xxx000001')
check('AC-077: hold response has correlation_id', ihr_hold['correlation_id'] == 'cid-test')

# Confident match, inbound_after_outbound, no records held.
ihr_after = ihr(
    {'match': 'confident', 'account_id': '001bb'},
    {'action': 'inbound_after_outbound', 'records_to_hold': [], 'records_after_send': [{'id': 'o3', 'status': 'Delivered'}]},
    {'ok': True, 'id': 'a0Xxx000002'}
)
check('AC-077: inbound_after_outbound response has held_count=0', ihr_after['action'] == 'inbound_after_outbound' and ihr_after['held_count'] == 0)

# Ambiguous match — no account_id.
ihr_amb = ihr(
    {'match': 'ambiguous', 'reason': 'no_account'},
    {'action': 'none', 'records_to_hold': [], 'records_after_send': []},
    {'ok': True, 'id': 'a0Xxx000003'}
)
check('AC-077: ambiguous response has match=ambiguous, account_id=None', ihr_amb['match'] == 'ambiguous' and ihr_amb['account_id'] is None)
check('AC-077: ambiguous response has held_count=0', ihr_amb['held_count'] == 0)

# AC-081: crm-relationship — derive relationship type from SF Contact + Opportunity query results
def rel(contacts, opps):
    return run('crm-relationship.dwl', {}, {
        'crmContacts': contacts,
        'crmOpportunities': opps,
    })

check('AC-081: no contacts, no opps -> none',                rel([], [])                                        == {'type': 'none', 'owner': None})
# AC-151: type is "opted_out" (aligns with decision-action.dwl canonical spec).
check('AC-081: opted-out contact -> opted_out',              rel([{'HasOptedOutOfEmail': True}], [])            == {'type': 'opted_out', 'owner': None})
check('AC-081: opted-out wins over open opp',                rel([{'HasOptedOutOfEmail': True}], [{'IsClosed': False}]) == {'type': 'opted_out', 'owner': None})
check('AC-081: open opp -> open_opportunity',                rel([{'HasOptedOutOfEmail': False}], [{'IsClosed': False}]) == {'type': 'open_opportunity', 'owner': None})
check('AC-081: not opted-out + no opp -> none',              rel([{'HasOptedOutOfEmail': False}], [])           == {'type': 'none', 'owner': None})

# AC-081: crm-recommendation — build ARIA_Recommendation__c payload
def rec(briefFit, briefTiming, crmRelationship, evidenceAgainst=None,
        pipelineWhatWouldChange=None, pipelineWhyMoved=None):
    extra_vars = {}
    if pipelineWhatWouldChange is not None:
        extra_vars['pipelineWhatWouldChange'] = pipelineWhatWouldChange
    if pipelineWhyMoved is not None:
        extra_vars['pipelineWhyMoved'] = pipelineWhyMoved
    return run('crm-recommendation.dwl', {}, {
        'briefFit': briefFit,
        'briefTiming': briefTiming,
        'crmRelationship': crmRelationship,
        'accountSave': {'id': '001rec000001'},
        'briefEvidenceAgainst': evidenceAgainst or [],
        **extra_vars,
    })

# Strong fit, hot timing, no relationship -> Contact, cold_outreach
rec_contact = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'}
)
check('AC-081: rec Contact action',         rec_contact['Action__c']  == 'Contact')
check('AC-081: rec cold_outreach route',    rec_contact['Route__c']   == 'cold_outreach')
check('AC-081: rec account_id set',         rec_contact['Account__c'] == '001rec000001')
check('AC-081: rec Run_At has DateTime format', bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})', str(rec_contact.get('Run_At__c') or ''))))
check('AC-081: Salesforce recommendation uses typed DateTime', 'var runAt = now()' in open(f'{D}/crm-recommendation.dwl').read() and 'Run_At__c:            runAt' in open(f'{D}/crm-recommendation.dwl').read())

# Strong fit, hot timing, open_opportunity -> Contact, warm_intro
rec_warm = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'open_opportunity'}
)
check('AC-081: rec warm_intro for open opp',  rec_warm['Route__c']  == 'warm_intro')

# Thin coverage -> Research, research_only
rec_research = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 30},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'}
)
check('AC-081: rec Research when coverage thin', rec_research['Action__c'] == 'Research')
check('AC-081: rec research_only route',         rec_research['Route__c']  == 'research_only')

# Weak fit, low timing -> Skip, none
rec_skip = rec(
    {'score': 30, 'tier': 'D', 'data_coverage': 70},
    {'signals': [{'status': 'not_detected'}], 'summary': {'total_strength': 0}},
    {'type': 'none'}
)
check('AC-081: rec Skip action',  rec_skip['Action__c'] == 'Skip')
check('AC-081: rec none route',   rec_skip['Route__c']  == 'none')

# AC-151: opted_out (aligned type) -> Skip, none
rec_optout = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'opted_out'}
)
check('AC-081: opted_out -> Skip',           rec_optout['Action__c'] == 'Skip')
check('AC-081: opted_out route is none',     rec_optout['Route__c']  == 'none')

# AC-015–022: evidenceAgainst from signal checks influences decision (via briefEvidenceAgainst)
rec_disq = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    evidenceAgainst=[{'type': 'disqualifier_hit', 'signal': 'news_mentions', 'detail': 'disqualifier keyword: layoffs'}]
)
check('AC-022: disqualifier_hit -> Skip',       rec_disq['Action__c'] == 'Skip')
check('AC-022: disqualifier_hit route none',    rec_disq['Route__c']  == 'none')

rec_entity = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    evidenceAgainst=[{'type': 'entity_ambiguity', 'signal': 'news_mentions', 'detail': 'entity name not found in passage'}]
)
check('AC-016: entity_ambiguity -> Research (buying unclear)', rec_entity['Action__c'] == 'Research')

rec_franchise = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    evidenceAgainst=[{'type': 'franchise_authority', 'signal': 'hiring_surge', 'detail': 'franchise keyword: franchise'}]
)
check('AC-018: franchise_authority -> Research (buying unclear)', rec_franchise['Action__c'] == 'Research')

rec_clear = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    evidenceAgainst=[]
)
check('AC-081: no evidence_against -> Contact unchanged', rec_clear['Action__c'] == 'Contact')
# Disqualifier present: whatWouldChange should include the disqualifiers_cleared flip (Skip -> Contact if cleared)
rec_disq_flip = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    evidenceAgainst=[{'type': 'disqualifier_hit', 'signal': 'news_mentions', 'detail': 'layoffs'}]
)
# AC-022 / AC-137: What_Would_Change__c comes from pipelineWhatWouldChange when provided; null otherwise.
rec_disq_flip_ai = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    evidenceAgainst=[{'type': 'disqualifier_hit', 'signal': 'news_mentions', 'detail': 'layoffs'}],
    pipelineWhatWouldChange='If disqualifiers_cleared → Contact action would change',
)
check('AC-022: disqualifiers_cleared flip appears in whatWouldChange (AI mode)', 'disqualifiers_cleared' in (rec_disq_flip_ai.get('What_Would_Change__c') or ''))
check('AC-137: What_Would_Change__c null in rules mode (no pipelineWhatWouldChange)', rec_disq_flip.get('What_Would_Change__c') is None)

# AC-149: missing briefFit -> scoring_data_missing = True (no phantom recommendation written)
rec_no_fit = rec(None, {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}}, {'type': 'none'})
check('AC-149: missing briefFit -> scoring_data_missing', rec_no_fit.get('scoring_data_missing') == True)
rec_zero_coverage = rec({'data_coverage': 0, 'score': 0}, {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}}, {'type': 'none'})
check('AC-149: data_coverage 0 with no tier -> scoring_data_missing', rec_zero_coverage.get('scoring_data_missing') == True)

# AC-150: signals clay_error -> scoring_data_missing = True
rec_clay_err = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'clay_error': 'timeout', 'signals': []},
    {'type': 'none'}
)
check('AC-150: clay_error -> scoring_data_missing', rec_clay_err.get('scoring_data_missing') == True)
check('AC-150: clay_error -> Timing unknown', rec_clay_err['Timing__c'] == 'unknown')

# AC-152: two companies with different tiers produce different actions (regression guard)
rec_tier_a = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'}
)
rec_tier_d = rec(
    {'score': 20, 'tier': 'D', 'data_coverage': 70},
    {'signals': [{'status': 'not_detected'}], 'summary': {'total_strength': 0}},
    {'type': 'none'}
)
check('AC-152: tier-A hot -> Contact', rec_tier_a['Action__c'] == 'Contact')
check('AC-152: tier-D no-timing -> Skip', rec_tier_d['Action__c'] == 'Skip')
check('AC-152: different tiers produce different actions (same-score regression guard)', rec_tier_a['Action__c'] != rec_tier_d['Action__c'])

# AC-149: good data -> scoring_data_missing is False (normal path unaffected)
check('AC-149: complete data -> scoring_data_missing False', rec_tier_a.get('scoring_data_missing') == False)

# AC-080: recommendation-route — derive Route__c from Action + Relationship
def route(action, relationship):
    return run('recommendation-route.dwl', {}, {
        'crmRequest': {'action': action, 'relationship': relationship},
    })

check('AC-080: Contact + none -> cold_outreach',          route('Contact', 'none')              == 'cold_outreach')
check('AC-080: Contact + open_opportunity -> warm_intro', route('Contact', 'open_opportunity')  == 'warm_intro')
check('AC-080: Contact + customer -> warm_intro',         route('Contact', 'customer')           == 'warm_intro')
check('AC-080: Contact + owned_and_active -> warm_intro', route('Contact', 'owned_and_active')   == 'warm_intro')
# AC-151: "opted_out" is the canonical value from crm-relationship.dwl.
check('AC-080: Contact + opted_out -> none',              route('Contact', 'opted_out')           == 'none')
check('AC-080: Research -> research_only',                route('Research', 'none')              == 'research_only')
check('AC-080: Research + customer -> research_only',     route('Research', 'customer')          == 'research_only')
check('AC-080: Watch -> none',                            route('Watch', 'none')                 == 'none')
check('AC-080: Skip -> none',                             route('Skip', 'open_opportunity')      == 'none')
check('AC-080: unknown action -> none',                   route('Analyze', 'none')               == 'none')

# =============================================================================
# AC-096: pipeline manifest shape — ask-response.dwl emits a pipeline object.
# =============================================================================
# Minimal vars that ask-response.dwl needs (all pipeline vars absent → null fields).
ask_resp_vars = {
    'reply': {'text': 'Test answer.', 'model': 'test-model'},
    'usage': {'input_tokens': 10, 'output_tokens': 5},
    'toolsUsed': [],
    'sources': [],
}
ask_resp = run('ask-response.dwl', {}, ask_resp_vars)
check('AC-096: ask-response has pipeline key',           isinstance(ask_resp.get('pipeline'), dict))
check('AC-096: pipeline has research/analysis/verification/draft',
      all(k in (ask_resp.get('pipeline') or {}) for k in ['research', 'analysis', 'verification', 'draft']))
check('AC-096: each pipeline step has latency_ms and provider',
      all(('latency_ms' in (ask_resp['pipeline'][k] or {})) and ('provider' in (ask_resp['pipeline'][k] or {}))
          for k in ['research', 'analysis', 'verification', 'draft']))
check('AC-096: analysis and verification model_used is null',
      ask_resp['pipeline']['analysis']['model_used'] is None and ask_resp['pipeline']['verification']['model_used'] is None)
check('AC-096: pre-Phase-6 keys unchanged',
      all(k in ask_resp for k in ['answer', 'model', 'usage', 'tools_used', 'sources', 'correlation_id']))

# =============================================================================
# AC-098: pipeline-analysis — stateless, offline, 5 anchor fixtures.
# =============================================================================
import os as _os, json as _json

_FIXTURES = _os.path.join(REPO, 'evals', 'fixtures', 'phase-6')

def load_fixture(name):
    with open(_os.path.join(_FIXTURES, name)) as f:
        return _json.load(f)

def analysis(fixture_name):
    pack = load_fixture(fixture_name)
    return run('pipeline-analysis.dwl', pack, {})

harbor_analysis   = analysis('harbor-and-pine.json')
ridgeline_analysis = analysis('ridgeline-outdoor.json')
greenway_analysis  = analysis('greenway-retail.json')
meadowbrook_analysis = analysis('meadowbrook.json')
clearfield_analysis  = analysis('clearfield-tools.json')

# Harbor & Pine: franchise_authority is a soft warning — strong fit + hot timing → contact (rep verifies franchise structure)
check('AC-098: harbor-and-pine -> contact',            harbor_analysis.get('action') == 'contact')
check('AC-098: harbor-and-pine readings.fit strong',   harbor_analysis.get('readings', {}).get('fit') == 'strong')
check('AC-098: harbor-and-pine what_would_change non-empty', bool(harbor_analysis.get('what_would_change')))
check('AC-098: harbor-and-pine provider=dataweave',    harbor_analysis.get('provider') == 'dataweave')
check('AC-098: harbor-and-pine model_used is null',    harbor_analysis.get('model_used') is None)

# Ridgeline: stale_signal in evidence_against, low total_strength -> watch
check('AC-098: ridgeline-outdoor -> watch',            ridgeline_analysis.get('action') == 'watch')
check('AC-098: ridgeline-outdoor readings.timing none', ridgeline_analysis.get('readings', {}).get('timing') == 'none')

# Greenway: entity_ambiguity in evidence_against -> research (buying authority unclear)
check('AC-098: greenway-retail -> research',           greenway_analysis.get('action') == 'research')

# Meadowbrook: owned_and_active relationship -> hand_to_owner
check('AC-098: meadowbrook -> hand_to_owner',          meadowbrook_analysis.get('action') == 'hand_to_owner')

# Clearfield: disqualifier_hit -> skip
check('AC-098: clearfield-tools -> skip',              clearfield_analysis.get('action') == 'skip')

# =============================================================================
# AC-154: pipeline-analysis-ai-request — Apollo contacts + tech stack in prompt
# =============================================================================
def ai_req(pack):
    return run('pipeline-analysis-ai-request.dwl', pack, {})

_ai_pack_base = {
    'account': {'name': 'Harbor & Pine', 'domain': 'harborandpine.com'},
    'icp_result': {'tier': 'A', 'data_coverage': 70, 'score': 85},
    'signals_result': {'signals': [{'status': 'detected', 'signal': 'hiring_surge', 'evidence': 'hiring 20 roles'}], 'summary': {'total_strength': 7}, 'status': 'ran'},
    'relationship': {'type': 'none'},
    'evidence_against': [],
}
# With Apollo data: both sections should appear in the prompt.
ai_req_with_apollo = ai_req(dict(_ai_pack_base, contacts=[{'name': 'Jane Doe', 'title': 'VP Ops'}, {'name': 'Bob Smith', 'title': 'CTO'}], tech_stack=['NetSuite', 'Shopify']))
ai_content_with = ai_req_with_apollo['messages'][0]['content']
check('AC-154: contacts section present when Apollo data provided', 'Jane Doe' in ai_content_with)
check('AC-154: tech stack section present when Apollo data provided', 'NetSuite' in ai_content_with)
check('AC-154: no email addresses in prompt', '@' not in ai_content_with)

# Without Apollo data: neither section should appear.
ai_req_no_apollo = ai_req(dict(_ai_pack_base, contacts=[], tech_stack=[]))
ai_content_without = ai_req_no_apollo['messages'][0]['content']
check('AC-154: contacts section absent when no Apollo data', 'Contacts' not in ai_content_without)
check('AC-154: tech stack section absent when no Apollo data', 'Tech stack' not in ai_content_without)

# Cap at 3 contacts and 10 tech stack items.
ai_req_capped = ai_req(dict(_ai_pack_base,
    contacts=[{'name': f'Person {i}', 'title': 'Role'} for i in range(5)],
    tech_stack=[f'Tool{i}' for i in range(15)]))
ai_content_capped = ai_req_capped['messages'][0]['content']
check('AC-154: max 3 contacts in prompt', ai_content_capped.count('Person') == 3)
check('AC-154: max 10 tech stack items in prompt', sum(1 for i in range(15) if f'Tool{i}' in ai_content_capped) <= 10)

# =============================================================================
# AC-164/165: discover-filter-request and discover-filter-response
# =============================================================================
_df_candidates = [
    {'domain': 'lululemon.com', 'name': 'Lululemon', 'industry': 'Retail', 'size': '10,001-50,000'},
    {'domain': 'walmart.com',   'name': 'Walmart',   'industry': 'Retail', 'size': '1,000,001+'},
    {'domain': 'acme-retail.com','name': 'Acme Retail','industry': 'Retail','size': '50-200'},
]
_df_icp = {'name': 'Multi-location North American retailers', 'pain_points': ['inventory visibility', 'stock-outs']}
df_req = run('discover-filter-request.dwl', {}, {'discoverCandidates': {'candidates': _df_candidates}, 'icp': _df_icp})
check('AC-164: filter request has max_tokens 600', df_req.get('max_tokens') == 600)
check('AC-164: filter request contains all 3 domains', all(c['domain'] in df_req['messages'][0]['content'] for c in _df_candidates))
check('AC-164: filter request has no extra top-level keys', set(df_req.keys()) <= {'model', 'max_tokens', 'stream', 'messages', 'system'})

def df_resp(model_text, candidates=_df_candidates):
    anthropic_resp = {'content': [{'type': 'text', 'text': model_text}]}
    return run('discover-filter-response.dwl', anthropic_resp, {'discoverCandidates': {'candidates': candidates}})

# Normal case: walmart dropped, lululemon + acme kept; c.com (not mentioned) also kept (opt-out).
_extra = _df_candidates + [{'domain': 'c.com', 'name': 'C Corp', 'industry': 'Retail', 'size': '100'}]
df_normal = df_resp('{"keep":["lululemon.com","acme-retail.com"],"dropped":[{"domain":"walmart.com","reason":"Fortune 500 mega-retailer"}]}', _extra)
check('AC-165: walmart dropped', 'walmart.com' not in df_normal['filtered'])
check('AC-165: lululemon kept', 'lululemon.com' in df_normal['filtered'])
check('AC-165: c.com kept (opt-out — not explicitly dropped)', 'c.com' in df_normal['filtered'])
check('AC-165: dropped list has reason', df_normal['dropped'][0]['reason'] == 'Fortune 500 mega-retailer')
check('AC-165: fallback=False on valid response', df_normal['fallback'] == False)

# Malformed JSON fallback — all candidates pass through.
df_fallback = df_resp('oops not json')
check('AC-165: malformed JSON -> fallback=True', df_fallback['fallback'] == True)
check('AC-165: fallback keeps all candidates', len(df_fallback['filtered']) == len(_df_candidates))

# =============================================================================
# AC-099: pipeline-verification — stale timing claim on Ridgeline.
# =============================================================================
def verification(fixture_name, analysis_result):
    pack = load_fixture(fixture_name)
    return run('pipeline-verification.dwl', {'analysis': analysis_result, 'research_pack': pack}, {})

ridgeline_verif = verification('ridgeline-outdoor.json', ridgeline_analysis)
ridgeline_verdicts = ridgeline_verif.get('claim_verdicts', [])

check('AC-099: verification returns claim_verdicts list',  isinstance(ridgeline_verdicts, list))
check('AC-099: ridgeline has at least one verdict',        len(ridgeline_verdicts) > 0)
# The detected signal has age_days=730 (> 180) -> unsupported
signal_verdicts = [v for v in ridgeline_verdicts if v.get('claim_type') == 'signal']
check('AC-099: ridgeline timing signal verdict is unsupported',
      any(v.get('verdict') == 'unsupported' for v in signal_verdicts))
# Check the specific event_date and pub_date are preserved
check('AC-099: ridgeline verdict carries event_date=2024-02',
      any(v.get('event_date') == '2024-02' for v in signal_verdicts))
check('AC-099: ridgeline verdict carries pub_date=2026-04',
      any(v.get('pub_date') == '2026-04' for v in signal_verdicts))
# No supported verdict for Ridgeline's timing signal
check('AC-099: ridgeline no supported signal verdict',
      not any(v.get('verdict') == 'supported' for v in signal_verdicts))
check('AC-099: verification provider=dataweave',  ridgeline_verif.get('provider') == 'dataweave')
check('AC-099: verification model_used is null',  ridgeline_verif.get('model_used') is None)

# Harbor & Pine has franchise_authority ea -> unsupported ea verdict
harbor_verif = verification('harbor-and-pine.json', harbor_analysis)
harbor_ea_verdicts = [v for v in harbor_verif.get('claim_verdicts', []) if v.get('claim_type') == 'evidence_against']
check('AC-099: harbor ea verdict is unsupported', any(v.get('verdict') == 'unsupported' for v in harbor_ea_verdicts))

# =============================================================================
# AC-100: pipeline-draft — unsupported timing claim becomes a question.
# =============================================================================
def draft(fixture_name, analysis_result, claim_verdicts):
    return run('pipeline-draft.dwl',
               {'analysis': analysis_result, 'claim_verdicts': claim_verdicts, 'seller_config': {'name': 'Stockwise'}},
               {})

ridgeline_draft = draft('ridgeline-outdoor.json', ridgeline_analysis, ridgeline_verdicts)
claim_map = ridgeline_draft.get('claim_map', [])

check('AC-100: draft returns claim_map list',      isinstance(claim_map, list))
check('AC-100: draft has draft_context',           isinstance(ridgeline_draft.get('draft_context'), dict))
check('AC-100: draft provider=dataweave',          ridgeline_draft.get('provider') == 'dataweave')

# Timing entry must be a question (unsupported verdict) not an assertion.
timing_entries = [c for c in claim_map if c.get('claim_type') == 'timing']
check('AC-100: ridgeline timing claim_map entry exists',  len(timing_entries) > 0)
check('AC-100: ridgeline timing claim is a question',
      all(c.get('type') == 'question' for c in timing_entries))
check('AC-100: ridgeline timing verdict is unsupported in claim_map',
      all(c.get('verdict') == 'unsupported' for c in timing_entries))

# Safety invariant: no assertion maps to unsupported verdict anywhere in the map.
assertion_unsupported = [c for c in claim_map if c.get('type') == 'assertion' and c.get('verdict') == 'unsupported']
check('AC-100: no assertion entry has unsupported verdict (safety invariant)',
      len(assertion_unsupported) == 0)

# Harbor & Pine analysis -> hand_to_owner (unsupported franchise ea) -> action entry should be a question.
harbor_draft = draft('harbor-and-pine.json', harbor_analysis, harbor_verif.get('claim_verdicts', []))
harbor_map = harbor_draft.get('claim_map', [])
harbor_action_entries = [c for c in harbor_map if c.get('claim_type') == 'action']
check('AC-100: harbor action with unsupported ea -> not an assertion with unsupported verdict',
      not any(c.get('type') == 'assertion' and c.get('verdict') == 'unsupported' for c in harbor_action_entries))

# =============================================================================
# AC-106: pipeline-buyer-role — deterministic role from matched trigger hypothesis.
# =============================================================================

def buyer_role(matched_triggers, account=None, icp_result=None):
    pack = {
        'matched_triggers': matched_triggers,
        'account':          account or {},
        'icp_result':       icp_result or {},
    }
    return run('pipeline-buyer-role.dwl', pack, {})

# Harbor & Pine: "new locations -> inventory spread across sites" -> Head of Operations.
hp_triggers = [{'signal': 'news_mentions', 'hypothesis': 'new locations -> inventory spread across sites'}]
hp_role = buyer_role(hp_triggers)
check('AC-106: matched trigger -> buyer_role non-null',   hp_role.get('buyer_role') is not None)
check('AC-106: new-locations trigger -> Head of Operations', hp_role.get('buyer_role') == 'Head of Operations')
check('AC-106: confidence is inferred',                   hp_role.get('confidence') == 'inferred')
check('AC-106: trigger_hypothesis populated',             bool(hp_role.get('trigger_hypothesis')))

# No matched triggers -> buyer_role is null.
no_role = buyer_role([])
check('AC-106: no triggers -> buyer_role null',           no_role.get('buyer_role') is None)
check('AC-106: no triggers -> confidence unknown',        no_role.get('confidence') == 'unknown')

# Hiring trigger -> COO.
hire_triggers = [{'signal': 'hiring_surge', 'hypothesis': 'hiring growth -> capacity expansion signal'}]
hire_role = buyer_role(hire_triggers)
check('AC-106: hiring trigger -> Chief Operating Officer', hire_role.get('buyer_role') == 'Chief Operating Officer')

# =============================================================================
# AC-107: pipeline-next-step — action -> one-line next step string.
# =============================================================================

def next_step(action, reason='', ea=None, buyer_role_str=None, account_name='Acme Corp'):
    pack = {
        'action':       action,
        'reason':       reason,
        'readings':     {'evidence_against': ea or []},
        'buyer_role':   buyer_role_str,
        'account_name': account_name,
    }
    return run('pipeline-next-step.dwl', pack, {})

# contact with buyer_role -> includes role and account name.
ns_contact = next_step('contact', buyer_role_str='Head of Operations', account_name='Harbor & Pine')
check('AC-107: contact -> non-empty next_step',           bool(ns_contact.get('next_step')))
check('AC-107: contact -> starts with Send',              (ns_contact.get('next_step') or '').startswith('Send'))
check('AC-107: contact -> includes buyer role',           'Head of Operations' in (ns_contact.get('next_step') or ''))

# contact without buyer_role -> fallback.
ns_contact_nb = next_step('contact', account_name='Ridgeline Outdoor')
check('AC-107: contact no role -> still non-empty',       bool(ns_contact_nb.get('next_step')))
check('AC-107: contact no role -> starts with Send',      (ns_contact_nb.get('next_step') or '').startswith('Send'))

# research with entity_ambiguity -> humanised unknown.
ns_research = next_step('research', ea=[{'type': 'entity_ambiguity', 'detail': 'ambiguous'}])
check('AC-107: research -> non-empty',                    bool(ns_research.get('next_step')))
check('AC-107: research -> starts with Confirm',          (ns_research.get('next_step') or '').startswith('Confirm'))
check('AC-107: research -> mentions entity identity',     'entity identity' in (ns_research.get('next_step') or ''))

# research with buying_authority_unclear.
ns_res_ba = next_step('research', ea=[{'type': 'buying_authority_unclear', 'detail': 'unclear'}])
check('AC-107: research buying_authority -> mentions buying authority',
      'buying authority' in (ns_res_ba.get('next_step') or ''))

# watch -> 30-day reminder.
ns_watch = next_step('watch')
check('AC-107: watch -> non-empty',                       bool(ns_watch.get('next_step')))
check('AC-107: watch -> mentions 30-day',                 '30-day' in (ns_watch.get('next_step') or ''))

# hand_to_owner -> route message.
ns_hto = next_step('hand_to_owner')
check('AC-107: hand_to_owner -> non-empty',               bool(ns_hto.get('next_step')))
check('AC-107: hand_to_owner -> mentions owner',          'owner' in (ns_hto.get('next_step') or '').lower())

# skip -> remove from list with reason.
ns_skip = next_step('skip', reason='Fit unknown — does not meet contact threshold')
check('AC-107: skip -> non-empty',                        bool(ns_skip.get('next_step')))
check('AC-107: skip -> starts with Remove',               (ns_skip.get('next_step') or '').startswith('Remove'))

# =============================================================================
# AC-101: backward compat — pre-Phase-6 ask-response keys are unchanged.
# =============================================================================
check('AC-101: answer key present and is string', isinstance(ask_resp.get('answer'), str))
check('AC-101: model key present',                'model' in ask_resp)
check('AC-101: usage key present',                'usage' in ask_resp)
check('AC-101: tools_used key present',           'tools_used' in ask_resp)
check('AC-101: sources key present',              'sources' in ask_resp)
check('AC-101: correlation_id key present',       'correlation_id' in ask_resp)
check('AC-101: pipeline is additive (not replacing any existing key)',
      set(['answer','model','usage','tools_used','sources','correlation_id']).issubset(set(ask_resp.keys())))

# =============================================================================
# AC-113: signals-specs includes careers and leadership
# =============================================================================
# Base account context for signals-specs
acct_ctx = {'account': {'profile': {'found': True, 'match_warning': None, 'name': 'Stockwise'}}, 'lookupDomain': 'stockwise.com'}
specs_result = run('signals-specs.dwl', {}, acct_ctx)
check('AC-113: signals-specs has careers key',    'careers' in specs_result)
check('AC-113: signals-specs has leadership key', 'leadership' in specs_result)
check('AC-113: careers query is site-scoped',     'site:stockwise.com' in specs_result['careers']['query'])
check('AC-113: leadership query mentions company', 'Stockwise' in specs_result['leadership']['query'])
check('AC-113: leadership has no date filter',     'start_date' not in specs_result.get('leadership', {}))
# Original 4 search specs still present.
for key in ['news', 'funding', 'hiring', 'tech']:
    check(f'AC-113: original signal spec "{key}" unchanged', key in specs_result)

# =============================================================================
# AC-114: signals-followup-specs builds correct follow-up queries
# =============================================================================
def followup_specs(signals):
    sigs_result = {'signals': signals}
    return run('signals-followup-specs.dwl', {}, {
        'pipelineSignalsResult': sigs_result,
        'signalSpecs': {'company': 'Stockwise'},
        'pipelineAccountDomain': 'stockwise.com'
    })

# 0 qualifying signals → []
fu0 = followup_specs([])
check('AC-114: 0 signals -> 0 follow-ups', fu0 == [])

# funding fired → 1 follow-up
fu1 = followup_specs([{'signal': 'funding', 'status': 'detected', 'strength': 2}])
check('AC-114: funding fired -> 1 follow-up',              len(fu1) == 1)
check('AC-114: funding follow-up query has expansion',     'expansion' in fu1[0].get('query', '').lower())
check('AC-114: funding follow-up has signal_type',         fu1[0].get('signal_type') == 'followup_funding')

# hiring_surge fired → 1 follow-up
fu2 = followup_specs([{'signal': 'hiring_surge', 'status': 'detected', 'strength': 2}])
check('AC-114: hiring fired -> 1 follow-up',               len(fu2) == 1)
check('AC-114: hiring follow-up has signal_type',          fu2[0].get('signal_type') == 'followup_hiring')

# All 3 qualifying signals → 3 follow-ups, capped at 3
fu3 = followup_specs([
    {'signal': 'funding',       'status': 'detected', 'strength': 2},
    {'signal': 'hiring_surge',  'status': 'detected', 'strength': 2},
    {'signal': 'news_mentions', 'status': 'detected', 'strength': 1}
])
check('AC-114: 3 signals fired -> 3 follow-ups', len(fu3) == 3)

# Not-detected signals do not generate follow-ups
fu_not = followup_specs([
    {'signal': 'funding', 'status': 'not_detected', 'strength': 0},
    {'signal': 'hiring_surge', 'status': 'not_detected', 'strength': 0}
])
check('AC-114: not_detected signals -> 0 follow-ups', fu_not == [])

# =============================================================================
# AC-123/128: ask-model-request includes apollo_research / location_research when enabled
# =============================================================================
# apolloEnabled=true: apollo_research tool present
req_apollo_on = run('ask-model-request.dwl', {}, dict(v, apolloEnabled=True, mapsEnabled=False))
tool_names_apollo = [t['name'] for t in req_apollo_on.get('tools', [])]
check('AC-123: apollo_research present when apolloEnabled=true', 'apollo_research' in tool_names_apollo)
check('AC-123: apollo_research absent when apolloEnabled=false', 'apollo_research' not in [t['name'] for t in req1.get('tools', [])])

# mapsEnabled=true: location_research tool present
req_maps_on = run('ask-model-request.dwl', {}, dict(v, apolloEnabled=False, mapsEnabled=True))
tool_names_maps = [t['name'] for t in req_maps_on.get('tools', [])]
check('AC-128: location_research present when mapsEnabled=true',  'location_research' in tool_names_maps)
check('AC-128: location_research absent when mapsEnabled=false',  'location_research' not in tool_names_apollo)

# =============================================================================
# AC-123: validate-tool-calls accepts/rejects apollo_research
# =============================================================================
v_apollo = dict(v, apolloEnabled=True, mapsEnabled=False)
# Valid apollo_research call
v_apollo['reply'] = {'toolCalls': [{'id': 'toolu_a1', 'name': 'apollo_research', 'input': {'domain': 'stockwise.com'}}]}
tc_apollo = run('validate-tool-calls.dwl', {}, v_apollo)
check('AC-123: apollo_research accepted with valid domain', tc_apollo.get('ok') is True)
check('AC-123: apollo_research query is tidied domain',     tc_apollo.get('calls', [{}])[0].get('query') == 'stockwise.com')
# apollo_research rejected when apolloEnabled=false
v_apollo_off = dict(v, apolloEnabled=False, mapsEnabled=False)
v_apollo_off['reply'] = {'toolCalls': [{'id': 'toolu_a2', 'name': 'apollo_research', 'input': {'domain': 'stockwise.com'}}]}
tc_apollo_off = run('validate-tool-calls.dwl', {}, v_apollo_off)
check('AC-123: apollo_research rejected when apolloEnabled=false', tc_apollo_off.get('ok') is False)

# Valid location_research call
v_maps_on = dict(v, apolloEnabled=False, mapsEnabled=True)
v_maps_on['reply'] = {'toolCalls': [{'id': 'toolu_m1', 'name': 'location_research', 'input': {'query': 'Stockwise'}}]}
tc_maps = run('validate-tool-calls.dwl', {}, v_maps_on)
check('AC-128: location_research accepted with valid query', tc_maps.get('ok') is True)

# =============================================================================
# AC-124: apollo-response shapes full, partial, and empty Apollo responses
# =============================================================================
apollo_full = {
  'organization': {
    'name': 'Stockwise',
    'website_url': 'stockwise.com',
    'current_technologies': [{'name': 'Salesforce', 'category': 'CRM'}, {'name': 'HubSpot', 'category': 'Marketing'}],
    'funding_events': [{'type': 'Series A', 'amount': 5000000, 'date': '2024-01-15', 'investors': [{'name': 'Accel'}]}]
  },
  'people': [
    {'name': 'Jane Smith', 'title': 'VP of Sales', 'linkedin_url': 'https://linkedin.com/in/janesmith'},
    {'name': 'John Doe',   'title': 'CTO',         'linkedin_url': 'https://linkedin.com/in/johndoe'},
    {'name': 'Alice Lee',  'title': 'CEO',          'linkedin_url': 'https://linkedin.com/in/alicelee'},
    {'name': 'Extra Person','title': 'Dir',         'linkedin_url': None}  # 4th contact — should be dropped
  ]
}
ar_full = run('apollo-response.dwl', json.dumps(apollo_full), {'toolCall': {'query': 'stockwise.com'}}, ext='txt')
check('AC-124: apollo full: 3 contacts max',         len(ar_full.get('contacts', [])) == 3)
check('AC-124: apollo full: tech_stack non-empty',   len(ar_full.get('tech_stack', [])) >= 1)
check('AC-124: apollo full: funding round present',  ar_full.get('funding', {}) is not None and ar_full['funding'].get('round') == 'Series A')
check('AC-124: apollo full: domain present',         ar_full.get('domain') == 'stockwise.com')

# Partial: no funding, no people
apollo_partial = {'organization': {'name': 'TinyCo', 'website_url': 'tinyco.com', 'current_technologies': []}, 'people': []}
ar_partial = run('apollo-response.dwl', json.dumps(apollo_partial), {'toolCall': {'query': 'tinyco.com'}}, ext='txt')
check('AC-124: apollo partial: contacts is []',   ar_partial.get('contacts', 'missing') == [])
check('AC-124: apollo partial: funding is null',  ar_partial.get('funding') is None)

# Empty
ar_empty = run('apollo-response.dwl', '{}', {'toolCall': {'query': 'unknown.com'}}, ext='txt')
check('AC-124: apollo empty: contacts []',    ar_empty.get('contacts', 'missing') == [])
check('AC-124: apollo empty: tech_stack []',  ar_empty.get('tech_stack', 'missing') == [])
check('AC-124: apollo empty: funding null',   ar_empty.get('funding') is None)

# =============================================================================
# AC-129: maps-response shapes responses for 8, 4, 1, and 0 locations
# =============================================================================
def make_maps(count, company='Stockwise'):
    places = [{'formatted_address': f'{i} Main St, City, CA'} for i in range(count)]
    return {'results': places, 'query': company}

maps_8 = run('maps-response.dwl', json.dumps(make_maps(8)), {'toolCall': {'query': 'Stockwise'}}, ext='txt')
check('AC-129: 8 locations -> strong',              maps_8.get('strength') == 'strong')
check('AC-129: 8 locations -> location_expansion',  maps_8.get('signal')   == 'location_expansion')
check('AC-129: 8 locations -> count=8',             maps_8.get('location_count') == 8)
check('AC-129: 8 locations -> max 3 addresses',     len(maps_8.get('sample_addresses', [])) <= 3)

maps_4 = run('maps-response.dwl', json.dumps(make_maps(4)), {'toolCall': {'query': 'Stockwise'}}, ext='txt')
check('AC-129: 4 locations -> moderate',            maps_4.get('strength') == 'moderate')

maps_1 = run('maps-response.dwl', json.dumps(make_maps(1)), {'toolCall': {'query': 'Stockwise'}}, ext='txt')
check('AC-129: 1 location -> weak',                 maps_1.get('strength') == 'weak')
check('AC-129: 1 location -> single_location',      maps_1.get('signal')   == 'single_location')

maps_0 = run('maps-response.dwl', json.dumps(make_maps(0)), {'toolCall': {'query': 'Stockwise'}}, ext='txt')
check('AC-129: 0 locations -> not_available',        maps_0.get('strength') == 'not_available')
check('AC-129: 0 locations -> unknown signal',       maps_0.get('signal')   == 'unknown')

# =============================================================================
# AC-125/130: pipeline-assemble-pack includes contacts, tech_stack, and location signal
# =============================================================================
icp_a  = {'score': 85, 'tier': 'A', 'data_coverage': 70, 'domain': 'stockwise.com', 'company': {'name': 'Stockwise', 'location': 'United States'}}
sigs_a = {'signals': [{'signal': 'hiring_surge', 'status': 'detected', 'strength': 2, 'evidence': 'x', 'source_url': 'http://x.com', 'date': '2024-01-01'}], 'summary': {'total_strength': 2, 'detected_count': 1}}
apollo_data = {'contacts': [{'name': 'Jane Smith', 'title': 'VP Sales', 'linkedin_url': 'http://li.com/j'}], 'tech_stack': ['Salesforce', 'HubSpot'], 'funding': None, 'domain': 'stockwise.com'}
maps_data   = {'location_count': 8, 'signal': 'location_expansion', 'strength': 'strong', 'sample_addresses': ['123 Main St'], 'company': 'Stockwise'}

# Add signal search results for AC-115 source passage testing.
signal_searches_a = {
    'news':       {'ok': True, 'results': [{'url': 'https://news.com/stock', 'title': 'Stockwise news', 'snippet': 'x' * 500}]},
    'funding':    {'ok': True, 'results': [{'url': 'https://funding.com/s', 'title': 'Funding', 'snippet': 'fund info'}]},
    'hiring':     {'ok': False, 'reason': 'timeout'},
    'tech':       {'ok': False, 'reason': 'timeout'},
    'careers':    {'ok': True, 'results': [{'url': 'https://stockwise.com/careers', 'title': 'Jobs', 'snippet': 'Open roles'}]},
    'leadership': {'ok': True, 'results': [{'url': 'https://news.com/leader', 'title': 'New VP', 'snippet': 'Hired'}]}
}
followup_searches_a = [
    {'ok': True, 'results': [{'url': 'https://news.com/expand', 'title': 'Expansion', 'snippet': 'uses of funds'}], 'signal_type': 'followup_funding'}
]

pack_with_apollo_maps = run('pipeline-assemble-pack.dwl', {}, {
    'pipelineIcpResult':     icp_a,
    'pipelineSignalsResult': sigs_a,
    'pipelineEvidenceAgainst': [],
    'pipelineApolloResult':  apollo_data,
    'pipelineMapsResult':    maps_data,
    'signalSearches':        signal_searches_a,
    'signalFollowupSearches': followup_searches_a,
    'sources': [], 'toolsUsed': [], 'usage': {'input_tokens': 0, 'output_tokens': 0}
})
check('AC-125: contacts present in research_pack',                 len(pack_with_apollo_maps.get('contacts', [])) == 1)
check('AC-125: tech_stack present in research_pack',               pack_with_apollo_maps.get('tech_stack', []) == ['Salesforce', 'HubSpot'])
check('AC-130: location_expansion signal present in signals_result', any(s.get('signal') == 'location_expansion' for s in pack_with_apollo_maps.get('signals_result', {}).get('signals', [])))
check('AC-130: existing signals preserved alongside location',      any(s.get('signal') == 'hiring_surge' for s in pack_with_apollo_maps.get('signals_result', {}).get('signals', [])))

# AC-115: source_passages have signal_type and fetch_date.
sp = pack_with_apollo_maps.get('source_passages', [])
check('AC-115: source_passages non-empty',                   len(sp) > 0)
check('AC-115: news passage has signal_type=news',           any(p.get('signal_type') == 'news' for p in sp))
check('AC-115: funding passage has signal_type=funding',     any(p.get('signal_type') == 'funding' for p in sp))
check('AC-115: careers passage has signal_type=careers',     any(p.get('signal_type') == 'careers' for p in sp))
check('AC-115: leadership passage has signal_type',          any(p.get('signal_type') == 'leadership' for p in sp))
check('AC-115: followup_funding passage present',            any(p.get('signal_type') == 'followup_funding' for p in sp))
check('AC-115: snippet truncated at 400 chars',              all(len(p.get('snippet') or '') <= 400 for p in sp))
check('AC-115: fetch_date present on all passages',          all('fetch_date' in p for p in sp))

# AC-126/130: without Apollo/Maps, contacts=[], tech_stack=[], no location signal
pack_no_apollo = run('pipeline-assemble-pack.dwl', {}, {
    'pipelineIcpResult':     icp_a,
    'pipelineSignalsResult': sigs_a,
    'pipelineEvidenceAgainst': [],
    'pipelineApolloResult':  None,
    'pipelineMapsResult':    None,
    'signalSearches': None, 'signalFollowupSearches': None,
    'sources': [], 'toolsUsed': [], 'usage': {'input_tokens': 0, 'output_tokens': 0}
})
check('AC-126: contacts=[] when Apollo not configured', pack_no_apollo.get('contacts', 'missing') == [])
check('AC-126: tech_stack=[] when Apollo not configured', pack_no_apollo.get('tech_stack', 'missing') == [])
check('AC-130: no location_expansion when Maps not configured', not any(s.get('signal') == 'location_expansion' for s in pack_no_apollo.get('signals_result', {}).get('signals', [])))
# Existing keys still present (backward compat).
for key in ['account', 'icp_result', 'signals_result', 'relationship', 'evidence_against', 'source_passages', 'tools_used', 'usage']:
    check(f'AC-125: backward-compat key "{key}" present', key in pack_no_apollo)

# =============================================================================
# AC-110: crm-recommendation includes ARIA_Trace_ID__c
# =============================================================================
check('AC-110: ARIA_Trace_ID__c present in recommendation output', 'ARIA_Trace_ID__c' in rec_contact)
check('AC-110: ARIA_Trace_ID__c equals correlationId placeholder',  rec_contact['ARIA_Trace_ID__c'] == 'cid-test')

# =============================================================================
# AC-112: trace-event-record builds correct record shape for all 5 event types
# =============================================================================
def trace_event(event_type, account='Stockwise', extra=None):
    return run('trace-event-record.dwl', {}, {
        'traceEventType':    event_type,
        'traceEventAccount': account,
        'traceEventExtra':   extra or {},
    })

tev_received = trace_event('ask_received', extra={'step': 'validate_request'})
check('AC-112: ask_received has Trace_ID__c',    tev_received.get('Trace_ID__c') == 'cid-test')
check('AC-112: ask_received has Event_Type__c',  tev_received.get('Event_Type__c') == 'ask_received')
check('AC-112: ask_received has Account_Name__c',tev_received.get('Account_Name__c') == 'Stockwise')
check('AC-112: ask_received Extra__c is string', isinstance(tev_received.get('Extra__c'), str))
check('AC-112: ask_received Extra__c <= 500 chars', len(tev_received.get('Extra__c', '')) <= 500)
check('AC-112: ask_received has Event_Timestamp__c', bool(tev_received.get('Event_Timestamp__c')))

tev_model = trace_event('model_call', extra={'round': 1, 'tools_offered': 'web_search'})
check('AC-112: model_call event type',           tev_model.get('Event_Type__c') == 'model_call')

tev_tool = trace_event('tool_call', extra={'tool': 'web_search', 'round': 1})
check('AC-112: tool_call event type',            tev_tool.get('Event_Type__c') == 'tool_call')

tev_crm = trace_event('crm_write', extra={'account_id': '001abc'})
check('AC-112: crm_write event type',            tev_crm.get('Event_Type__c') == 'crm_write')

tev_answered = trace_event('ask_answered', extra={'model': 'claude-haiku-4-5-20251001', 'searches': 1})
check('AC-112: ask_answered event type',         tev_answered.get('Event_Type__c') == 'ask_answered')

# Extra blob truncation: 600-char string must be cut to 500.
big_extra = {'x': 'a' * 600}
tev_big = trace_event('ask_received', extra=big_extra)
check('AC-112: Extra__c truncated to 500 chars when input is large', len(tev_big.get('Extra__c', '')) <= 500)

# =============================================================================
# AC-136/137: crm-recommendation ARIA_Why_Moved__c and What_Would_Change__c (AI vs rules mode)
# =============================================================================
rec_ai_mode = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    pipelineWhyMoved='Moved from Watch to Contact: funding_round signal appeared (Series B, $12M, 6 weeks ago) and hiring_surge detected.',
    pipelineWhatWouldChange='If funding signal disappears, action would revert to Watch.',
)
check('AC-136: ARIA_Why_Moved__c set in AI mode',    bool(rec_ai_mode.get('ARIA_Why_Moved__c')))
check('AC-136: ARIA_Why_Moved__c <= 500 chars',      len(rec_ai_mode.get('ARIA_Why_Moved__c') or '') <= 500)
check('AC-137: What_Would_Change__c set in AI mode', bool(rec_ai_mode.get('What_Would_Change__c')))
check('AC-137: What_Would_Change__c uses AI value',  'funding' in (rec_ai_mode.get('What_Would_Change__c') or ''))

# Rules mode: neither pipeline var provided → both fields null.
rec_rules_mode = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
)
check('AC-136: ARIA_Why_Moved__c null in rules mode',    rec_rules_mode.get('ARIA_Why_Moved__c') is None)
check('AC-137: What_Would_Change__c null in rules mode', rec_rules_mode.get('What_Would_Change__c') is None)

# Truncation: whyMoved > 500 chars must be cut to 500.
long_why = 'x' * 600
rec_long = rec(
    {'score': 85, 'tier': 'A', 'data_coverage': 70},
    {'signals': [{'status': 'detected'}], 'summary': {'total_strength': 7}},
    {'type': 'none'},
    pipelineWhyMoved=long_why,
)
check('AC-136: ARIA_Why_Moved__c truncated to 500 chars', len(rec_long.get('ARIA_Why_Moved__c') or '') == 500)

# =============================================================================
# AC-146: monitor-task-builder builds correct Salesforce Task shape
# =============================================================================
def monitor_task(message, evidence='', owner_id=None):
    vars_ = {
        'monitorAlert': {'type': 'ready_now', 'account': 'Stockwise', 'domain': 'stockwise.com',
                         'message': message, 'evidence': evidence},
    }
    if owner_id:
        vars_['monitorAccountOwnerId'] = owner_id
    return run('monitor-task-builder.dwl', {}, vars_)

mtask = monitor_task('Stockwise is ready now — funding signal appeared', evidence='Series B $12M 6 weeks ago', owner_id='005x0000001abc')
check('AC-146: Task Subject set',               bool(mtask.get('Subject')))
check('AC-146: Task Subject <= 255 chars',      len(mtask.get('Subject') or '') <= 255)
check('AC-146: Task Status = Not Started',      mtask.get('Status') == 'Not Started')
check('AC-146: Task ActivityDate is non-null',  bool(mtask.get('ActivityDate')))
monitor_task_source = open(f'{D}/monitor-task-builder.dwl').read()
check('AC-146: Salesforce monitor Task uses Date type', 'var today = now() as Date' in monitor_task_source and '  nextDate\n}' in monitor_task_source and 'ActivityDate:  activityDate' in monitor_task_source)
check('AC-146: Task Description has evidence',  'Series B' in (mtask.get('Description') or ''))
check('AC-146: Task OwnerId set when provided', mtask.get('OwnerId') == '005x0000001abc')

# CRM sync Task uses Salesforce Date type for ActivityDate.
crm_sync_task = run('crm-records.dwl', {}, {
    'crmMatches': [],
    'crmRequest': {'domain': 'spiko.io', 'outreach': {'subject': 'Quick question', 'body': 'Would a short conversation make sense?'}},
    'brief': {'company': 'Spiko', 'verdict': {'label': 'Great fit, reach out now', 'fit': 'strong', 'timing': 'hot'},
              'fit': {'score': 85, 'tier': 'A', 'icp_name': 'Demo', 'breakdown': []}, 'signals': []},
})
check('CRM sync Task has a date-only ActivityDate', bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(crm_sync_task['task'].get('ActivityDate') or ''))))
crm_records_source = open(f'{D}/crm-records.dwl').read()
check('CRM sync Task ActivityDate is a typed Salesforce Date', 'var today = now() as Date' in crm_records_source and 'ActivityDate: today' in crm_records_source)

# Subject truncation: message > 255 chars must be cut to 255.
mtask_long = monitor_task('A' * 300)
check('AC-146: Task Subject truncated to 255 chars', len(mtask_long.get('Subject') or '') == 255)

# No owner: OwnerId should be null.
mtask_no_owner = monitor_task('Alert with no owner')
check('AC-146: Task OwnerId null when not provided', mtask_no_owner.get('OwnerId') is None)

# =============================================================================
# AC-147: monitor-slack-payload builds correct Slack block structure
# =============================================================================
def slack_payload(account, message, evidence=''):
    return run('monitor-slack-payload.dwl', {}, {
        'monitorAlert': {'type': 'signal_up', 'account': account, 'domain': 'example.com',
                         'message': message, 'evidence': evidence},
    })

spay = slack_payload('Stockwise', 'Hiring surge detected', evidence='VP Sales hire 3 weeks ago')
check('AC-147: Slack payload has text key',         'text' in spay)
check('AC-147: Slack payload has blocks list',      isinstance(spay.get('blocks'), list))
check('AC-147: Slack blocks[0] type=section',       (spay.get('blocks') or [{}])[0].get('type') == 'section')
check('AC-147: Slack blocks[0].text.type=mrkdwn',   (spay.get('blocks') or [{}])[0].get('text', {}).get('type') == 'mrkdwn')
check('AC-147: Slack text includes account',        'Stockwise' in (spay.get('text') or ''))
check('AC-147: Slack blocks text includes account', 'Stockwise' in ((spay.get('blocks') or [{}])[0].get('text', {}).get('text') or ''))

# =============================================================================
# AC-167: company-ai-request.dwl — builds Anthropic request from company + ICP
# =============================================================================
def ai_request(company, icp=None, signal_result=None, apollo=None, history=None):
    vars_ = {
        'icp': icp or {'name': 'B2B SaaS', 'pain_points': ['manual ops', 'slow growth']},
        'signalResult': signal_result or {},
        'apolloResult': apollo or {},
    }
    if history is not None:
        vars_['historicalContext'] = history
    return run('company-ai-request.dwl', company, vars_, ext='json')

air = ai_request({'name': 'Acme Corp', 'industry': 'SaaS', 'size': '50-200', 'type': 'Private', 'country': 'US', 'description': 'Workflow automation platform'})
check('AC-167: request has model field',          bool(air.get('model')))
check('AC-167: request max_tokens=400',           air.get('max_tokens') == 400)
check('AC-167: request stream=false',             air.get('stream') == False)
check('AC-167: messages is list of one',          isinstance(air.get('messages'), list) and len(air['messages']) == 1)
check('AC-167: message role=user',                air['messages'][0].get('role') == 'user')
check('AC-167: content includes company name',    'Acme Corp' in (air['messages'][0].get('content') or ''))
check('AC-167: content includes ICP name',        'B2B SaaS' in (air['messages'][0].get('content') or ''))
check('AC-167: content includes pain point',      'manual ops' in (air['messages'][0].get('content') or ''))
check('AC-167: JSON schema in prompt',            'fit' in (air['messages'][0].get('content') or '') and 'action' in (air['messages'][0].get('content') or ''))

# Apollo tech stack surfaces in prompt.
air_tech = ai_request({'name': 'TechCo', 'industry': 'Fintech'}, apollo={'tech_stack': ['Salesforce', 'HubSpot', 'AWS']})
check('AC-167: tech stack included when present', 'Salesforce' in (air_tech['messages'][0].get('content') or ''))

# Historical context surfaces when provided.
air_hist = ai_request({'name': 'HistoryCo'}, history='Rep flagged as not a fit last quarter.')
check('AC-167: historical context included when present', 'Rep flagged' in (air_hist['messages'][0].get('content') or ''))

# Description truncated to 300 chars.
long_desc = 'D' * 400
air_long = ai_request({'name': 'BigDesc', 'description': long_desc})
content_long = air_long['messages'][0].get('content') or ''
import re as _re
_desc_runs = _re.findall('D{10,}', content_long)
check('AC-167: description truncated to 300 chars in prompt', bool(_desc_runs) and max(len(r) for r in _desc_runs) <= 300)

# =============================================================================
# AC-168: company-ai-response.dwl — parses Anthropic response into ARIA shape
# =============================================================================
def ai_response(text, content_type='text'):
    payload = {'content': [{'type': content_type, 'text': text}]}
    return run('company-ai-response.dwl', payload, {})

good_json = '{"fit":"strong","score":85,"reasoning":"Great product-market fit.","action":"Contact","what_would_change":"Lower price point.","confidence":"high"}'
resp = ai_response(good_json)
check('AC-168: ai_driven=true on valid response',     resp.get('ai_driven') == True)
check('AC-168: score preserved',                      resp.get('score') == 85)
check('AC-168: tier=A for score 85',                  resp.get('tier') == 'A')
check('AC-168: fit=strong',                           resp.get('fit') == 'strong')
check('AC-168: action=Contact',                       resp.get('action') == 'Contact')
check('AC-168: reasoning present',                    bool(resp.get('reasoning')))
check('AC-168: confidence=high',                      resp.get('confidence') == 'high')

# Lowercase action should be capitalised.
lower_action = '{"fit":"mid","score":60,"reasoning":"Decent fit.","action":"watch","what_would_change":"More signals.","confidence":"medium"}'
resp_lower = ai_response(lower_action)
check('AC-168: lowercase action capitalised',         resp_lower.get('action') == 'Watch')
check('AC-168: tier=B for score 60',                  resp_lower.get('tier') == 'B')

# Markdown fences stripped.
fenced = '```json\n' + good_json + '\n```'
resp_fenced = ai_response(fenced)
check('AC-168: markdown fences stripped',             resp_fenced.get('ai_driven') == True and resp_fenced.get('score') == 85)

# Score derived from fit when model omits it.
no_score = '{"fit":"weak","reasoning":"Weak match.","action":"Skip","what_would_change":"Better timing.","confidence":"low"}'
resp_no_score = ai_response(no_score)
check('AC-168: score derived from fit when absent',   resp_no_score.get('score') == 40)
check('AC-168: tier=C for score 40',                  resp_no_score.get('tier') == 'C')

# Malformed JSON → ai_driven=false (DataWeave fallback).
resp_bad = ai_response('not valid json at all')
check('AC-168: malformed JSON → ai_driven=false',     resp_bad.get('ai_driven') == False)
check('AC-168: malformed JSON → score=null',          resp_bad.get('score') is None)

# Non-text block type → fallback.
resp_no_text = run('company-ai-response.dwl', {'content': [{'type': 'tool_use', 'text': good_json}]}, {})
check('AC-168: non-text content block → ai_driven=false', resp_no_text.get('ai_driven') == False)

# The demo regression spans provider identity, qualification, ranking and the saved assessment.
import xml.etree.ElementTree as ET
# CloudHub must use its managed store when resolving a saved profile during outreach.
deploy = ET.parse(REPO + '/aria-mule/pom.xml').find('.//{*}cloudhub2Deployment')
check('CloudHub uses Object Store v2 without the Runtime Fabric gateway',
      deploy.findtext('{*}integrations/{*}services/{*}objectStoreV2/{*}enabled') == 'true'
      and deploy.findtext('{*}deploymentSettings/{*}persistentObjectStore', 'false') == 'false')
# Outreach enters the account scorer directly, with no discovery request to initialize its settings.
account_flow = ET.parse(REPO + '/aria-mule/src/main/mule/icp.xml').find('.//{*}flow[@name="aria-icp-score-account"]')
funding_branch = next(node for node in account_flow.iterfind('.//{*}when') if 'intent.stages' in node.get('expression', ''))
processors = list(funding_branch.iter())
settings = funding_branch.find('.//{*}set-variable[@variableName="discoverConfig"]')
qualify = funding_branch.find('{*}flow-ref[@name="aria-qualify-candidate"]')
check('Standalone funding checks initialize provider settings before qualification',
      settings is not None and qualify is not None and settings.get('resource') == 'dw/discover-config.dwl'
      and processors.index(settings) < processors.index(qualify))
stage_icp = json.load(open(REPO + '/tests/fixtures/funding-stage-icp.json'))
check('Series A–E demo profile validates', run('icp-validate.dwl', {}, {'icpCandidate': stage_icp})['ok'])
# AC-186: GTM startup demo ICP — full buyer description + signals + stages all validate.
gtm_icp = json.load(open(REPO + '/tests/fixtures/gtm-startup-icp.json'))
gtm_valid = run('icp-validate.dwl', {}, {'icpCandidate': gtm_icp})
check('AC-186: GTM startup demo ICP validates — stages and signals accepted', gtm_valid['ok'] is True)
check('AC-186: GTM demo ICP preserves all five stages', gtm_valid['icp']['intent']['stages'] == ['Series A','Series B','Series C','Series D','Series E'])
check('AC-186: GTM demo ICP preserves all four signals', len(gtm_valid['icp']['intent']['signals']) == 4)
check('AC-186: GTM demo ICP buyer and offer fields non-empty', bool(gtm_valid['icp']['intent']['buyer']) and bool(gtm_valid['icp']['intent']['offer']))
# Editing a saved profile starts from the same words the seller approved.
described = dict(stage_icp, description='We sell to startups across industries.')
saved = run('icp-validate.dwl', {}, {'icpCandidate': described})['icp']
check('Saving retains the buyer description and the complete requirements', saved['description'] == described['description'] and saved['intent'] == described['intent'])
demo_vars = {'icp': stage_icp, 'candidate': {'domain':'arc.example','found': True}}
def funding_lookup(domain, events, **fields):
    return run('apollo-response.dwl', {'organization': dict(primary_domain=domain, funding_events=events, **fields)}, {})
early = {'date':'2021-02-03','type':'Seed'}
latest = {'funded_date':'2023-04-05','type':'series_b'}
def assess(record):
    ctx = dict(demo_vars, stageRecord=record)
    ctx['candidate'] = run('discover-stage-facts.dwl', {}, ctx)
    ctx['qualification'] = run('discover-qualification.dwl', {}, ctx)
    scored = run('icp-score.dwl', run('discover-stage-profile.dwl', {}, ctx), ctx)
    return run('discover-row.dwl', {}, dict(ctx, icpScore=scored))
verified = assess(funding_lookup('arc.example',[latest,early]))
check('Latest dated round wins, domain matches, score has evidence', verified['qualification'] == dict(status='match',reason='Passed configured requirements',stage='Series B',date='2023-04-05',source='Apollo') and verified['score'] == 100 and verified['breakdown'][0]['points'] == 100)
for label, record, expected in [
    ('wrong domain', funding_lookup('different.example',[latest]),'research'),
    ('no dates', funding_lookup('arc.example',[latest,{'type':'Series F'}]),'research'),
    ('future', funding_lookup('arc.example',[dict(latest,funded_date='2099-01-01')]),'research'),
    ('round outside range',funding_lookup('arc.example',[early]),'outside'),
    ('public enterprise despite old funding',funding_lookup('arc.example',[latest],publicly_traded_symbol='ARC'),'outside')]:
    check(label, assess(record)['qualification']['status'] == expected)
pool = [dict(verified,domain='row%d.example'%i,score=30) for i in range(10)] + [verified]
pool += [dict(verified,domain='public.example',qualification={'status':'outside'}),dict(verified,domain='unknown.example',qualification={'status':'research','reason':'Stage unverified'})]
ranked = run('discover-rank.dwl',pool,{'discoverRequest':{'limit':10}})
check('Candidate 11 wins Top 10; unknown and excluded candidates stay separate',ranked['rows'][0] == verified and len(ranked['rows']) == 10 and ranked['outside'] == 1 and len(ranked['research']) == 1 and ranked['evaluated'] == 13)
clean = run('discover-rows.dwl',{},dict(discoverRanked=ranked))
snapshot = run('discover-response.dwl',{},dict(discoverRows=clean))['results'][0]
check('Saved search response preserves the assessment exactly',all(snapshot[k] == verified[k] for k in ('domain','score','tier','qualification','breakdown','missing_data','data_coverage')))
# The alternate provider uses the buyer requirements even when no funding round was requested.
buyer_search = run_text('discover-buyer-search-text.dwl', {'icp':{'intent':{'buyer':'Independent practices','industries':['Dental Practices']}},'clayQuery':{'used':{'countries':['Canada']}}})
check('Unmapped industry search preserves sector and geography', buyer_search.strip() == 'Independent practices. Dental Practices. Canada')
seed_profile = dict(stage_icp, name='Seed buyers', intent=dict(stage_icp['intent'], stages=['Seed']))
check('Changing the target stage changes which companies qualify',
      run('discover-qualification.dwl',{},dict(demo_vars,icp=seed_profile,stageRecord=funding_lookup('arc.example',[early])))['status']=='match' and
      run('discover-qualification.dwl',{},dict(demo_vars,icp=seed_profile,stageRecord=funding_lookup('arc.example',[latest])))['status']=='outside')
check('Missing assessment never qualifies',run('discover-rank.dwl',[{'domain':'unknown.example'}],{})['research'][0]['domain'] == 'unknown.example')
for geography, industry, size, expected in [('Canada','Retail',80,'match'),('Canada','Retail',10,'outside'),('Canada',None,80,'research'),('France','Retail',80,'outside')]:
    retail = {'intent':dict(stages=[],countries=['Canada'],industries=['Retail'],minEmployees=50,maxEmployees=100)}
    facts = dict(domain='store.example',country=geography,industry=industry,size=size)
    check('Independent retail ICP (%s, %s, %s)'%(geography,industry,size),run('discover-qualification.dwl',{},dict(icp=retail,candidate=facts))['status']==expected)
check('Full rejection keeps zero candidates',run('discover-filter-apply.dwl',{},dict(discoverCandidates={'candidates':pool},discoverFilterResult={'filtered':[]}))['candidates'] == [])
check('Unrecognized company-search reply is an error', not run('discover-stage-candidates.dwl',{'unexpected':[]},{})['ok'] and not run('discover-provider-read.dwl',{'unexpected':[]},{})['ok'])
check('Company search with an empty array is a successful zero',run('discover-stage-candidates.dwl',{'results':[]},{})['rows'] == [])
check('All funding lookups failing is retryable',run('discover-body.dwl',{},dict(discoverRanked=dict(evaluated=3,provider_failures=3)))['status'] == 503)
# A provider outage is a funding error only when the approved buyer requires a round.
def outage_search(intent, candidates):
    rows = []
    for candidate in candidates:
        ctx = dict(icp={'intent':intent}, candidate=candidate, stageRecord={'unavailable':True})
        ctx['qualification'] = run('discover-qualification.dwl',{},ctx)
        rows.append(run('discover-row.dwl',{},ctx))
    ranked = run('discover-rank.dwl',rows,{})
    response = run('discover-response.dwl',{},dict(discoverRows=ranked['rows']))
    outcome = run('discover-body.dwl',{},dict(discoverRanked=ranked,discoverResponse=response))
    return ranked, outcome
country_only = {'countries':['Canada']}
known = {'domain':'known.example','country':'Canada'}
unknown = {'domain':'unknown.example'}
outside = {'domain':'outside.example','country':'France'}
optional, ok = outage_search(country_only,[known,unknown,outside])
check('Optional Apollo outage preserves matches, exclusions and the missing company fact',
      ok['status']==200 and [r['domain'] for r in optional['rows']]==['known.example'] and
      optional['outside']==1 and 'HQ country unverified' in optional['research'][0]['reason'] and optional['enrichment_unavailable'])
research_only, ok = outage_search(country_only,[unknown])
check('An entire batch missing optional company facts remains available for research', ok['status']==200 and len(research_only['research'])==1)
requires_stage = dict(country_only,stages=['Series B'])
blocked, failed = outage_search(requires_stage,[known,unknown])
check('Only a required round blocked for every candidate reports a funding outage', failed.get('error')=='FUNDING_PROVIDER_UNAVAILABLE' and failed['status']==503)
mixed, ok = outage_search(requires_stage,[known,outside])
check('Independent exclusions survive a required funding outage',ok['status']==200 and mixed['outside']==1 and len(mixed['research'])==1)
check('Provider directory is not the candidate company',run('discover-stage-candidates.dwl',{'results':[{'url':'https://linkedin.com/company/fake','title':'Fake'}]}, {})['rows'][0]['domain'] is None)
check('AI drafts require buyer intent; legacy stored profiles still validate',not pcheck(ICP)['ok'] and run('icp-validate.dwl',{},dict(icpCandidate=ICP))['ok'])

# The independent extraction sees the original buyer language, not the draft's interpretation.
original = 'Our buyers are startups whose latest round is Series A, B, C, D, or E.'
audit = run('icp-requirements-request.dwl', {}, dict(proposeRequest={'description':original}, proposeConfig=PCFG))
check('Independent review only sees the original description', audit['messages'] == [{'role':'user','content':original}])
proof = {'fields':[{'field':'stages','quote':'latest round is Series A, B, C, D, or E','values':stage_icp['intent']['stages']}], 'unrestricted':None}
def reviewed(intent, evidence=proof, description=original):
    return run('icp-validate.dwl', {}, {'icpCandidate':dict(stage_icp,intent=intent,coverage=evidence,description=description)})
buyer = stage_icp['intent']
check('All requested stages preserved on the successful path', reviewed(buyer)['icp']['coverage'] == proof)
for wrong in [dict(buyer,stages=[]),dict(buyer,stages=[],other=['Must have completed funding']),dict(buyer,stages=['Series A']),dict(buyer,countries=['Canada'])]:
    check('Omitted, misplaced, truncated or invented buyer constraint blocks saving', not reviewed(wrong)['ok'])
empty = dict(buyer,stages=[])
check('No constraints cannot authorize every company', not reviewed(empty,{'fields':[]})['ok'] and run('discover-qualification.dwl', {}, {'icp':{'intent':empty},'candidate':{}})['status']=='research')
check('Explicitly unrestricted audience can qualify',reviewed(empty,{'fields':[],'unrestricted':'all companies'},'We sell to all companies.')['ok'])
check('Legacy descriptive profile without a reviewed mapping is blocked before search', G(discoverRequest=okreq,icp=stage_icp,icpResolve={'ok':True},discoverConfig={'provider':'clay'})['error']=='ICP_REVIEW_REQUIRED')
evidence = {'fields':[{'field':'countries','quote':'Canada','values':['Canada']},{'field':'minEmployees','quote':'at least 30 employees','values':[30]}]}
regional = dict(empty,countries=['Canada'],minEmployees=30)
check('Geography and numeric requirements use the same review', reviewed(regional,evidence,'Canada with at least 30 employees')['ok'] and not reviewed(dict(regional,minEmployees=10),evidence,'Canada with at least 30 employees')['ok'])
check('Invented source quote fails closed', not reviewed(regional,evidence,'Canadian businesses with thirty employees')['ok'])
# A signal-only question already has its answer; the optional account decision needs a scored account.
def needs_account_analysis(fit, signals):
    return run('ask-analyze-account.dwl', {}, dict(pipelineIcpResult=fit,pipelineSignalsResult=signals))
signal_only = {'domain':'example.org', 'signals':[]}
scored = {'score':58,'domain':'example.org'}
check('Signals alone bypass optional account analysis', needs_account_analysis(None,signal_only) is False)
check('Only matching account evidence enters optional analysis', needs_account_analysis(scored,signal_only) and not needs_account_analysis(dict(scored,domain='other.example'),signal_only))
# A seller priority needs both attributable evidence and an approved preference.
event = dict(signal='hiring_surge', status='detected', strength=1, evidence='Hiring a maintenance technician', source_url='https://mill.example/jobs', as_of='2026-01-12')
recommendation = dict(signal='hiring_surge', preference='Maintenance hiring', quote='maintenance technician', reason='The posted role matches the maintenance team you target.')
def reviewed_rows(note, offer='Maintenance hiring'):
    row = dict(R('mill.example', 85, 'A', 1), observations=[event], signals_status='ran')
    other = dict(R('bank.example', 85, 'A', 3), observations=[], signals_status='ran')
    return run('discover-prioritize.dwl', {}, dict(icp={'intent':{'signals':[offer]}}, discoverRows=[other,row], discoverRequest={'limit':2}, whyRead={'observations':{'mill.example':[note]}}))
check('A dated and sourced seller priority breaks fit ties',reviewed_rows(recommendation)[0]['domain']=='mill.example')
check('A different seller cannot inherit a priority match',reviewed_rows(recommendation, 'New warehouse opening')[1]['priority_matches']==0)
check('A fabricated quote cannot earn priority',reviewed_rows(dict(recommendation, quote='plant opening'))[1]['priority_matches']==0)
# Preserve short, distinct reasons across model parsing, ranking and the wire response.
def explained_companies():
    rows, notes = [], []
    for domain, fact, reason in [
        ('mill.example', 'A second milling line is opening.', 'Ask who will maintain the new line.'),
        ('plant.example', 'A reliability planner role is open.', 'Confirm who owns maintenance planning.'),
    ]:
        rows.append(dict(R(domain,100,'A'),signals_status='ran',observations=[dict(event,evidence=fact)]))
        notes.append(dict(domain=domain,action='Research',action_reason=reason,
                          observations=[dict(signal=event['signal'],quote=fact,reason=reason)]))
    # Independent signal findings remain useful even when a fit summary is missing.
    extracted = run('discover-why-read.dwl',{},dict(discoverRows=rows,reply={'text':json.dumps({'items':notes})}))
    ranked = run('discover-prioritize.dwl',{},dict(discoverRows=rows,whyRead=extracted))
    output = run('discover-response.dwl',{},dict(discoverRows=ranked,whyRead=extracted))
    return [(r['action_reason'],r['observations'][0]['relevance']) for r in output['results']]
check('Each company keeps its own short action and signal explanation',
      explained_companies() == [(s,s) for s in ['Ask who will maintain the new line.','Confirm who owns maintenance planning.']])
short_page = {'url':'https://mill.example/news','text':'A second milling line is opening.'}
pages = run('seller-evidence-pages.dwl',{'results':[short_page,dict(short_page,text='x'*4100)]},{})
check('Evidence preserves short source passages and caps oversized pages',pages[0]==short_page and len(pages[1]['text'])==4000)
# Stage groups preserve the retrieval budget and never import seller wording into the query.
parts=run('discover-company-searches.dwl',{},dict(icp={'intent':{'stages':['A','B','C','D','E'],'offer':'SELLER-ONLY','countries':['Canada']}},clayQuery={'used':{'countries':['Canada']}},discoverRequest={'limit':10}))
check('Stage search covers three groups within 20 results',len(parts)==3 and sum(x['limit'] for x in parts)==20 and all('Canada' in x['query'] and 'SELLER-ONLY' not in x['query'] for x in parts))
batch=lambda rows:{'payload':{'ok':True,'rows':[{'domain':x} for x in rows],'resultsReturned':len(rows)}}
merged=run('discover-merge-searches.dwl',[batch(['a','b']),batch(['c'])],{})
check('Stage search mixes early candidates across groups',[r['domain'] for r in merged['rows']]==['a','c','b'])
check('A failed stage batch never becomes a false empty search',run('discover-merge-searches.dwl',[batch([]),{'payload':{'ok':False,'status':502}}],{})['ok']==False)
# A person's current organization must match the requested employer.
peeps={'people':[{'id':'abc123','first_name':'Ana','title':'Operations Director','organization':{'id':'m1','name':'Mill'}},{'first_name':'Sam','title':'VP','organization':{'name':'Elsewhere'}}]}
prun=run('apollo-people-response.dwl',peeps,{'apolloOrg':{'organization_id':'m1','facts':{'name':'Mill'}}})
check('People search keeps the current employer and never expands a masked surname',prun['status']=='found' and [x['name'] for x in prun['contacts']]==['Ana'])
check('Malformed people response is distinguishable from zero contacts',run('apollo-people-response.dwl',{}, {})['status']=='unreadable')
# Approved plans select a retrieval tool, never executable provider filters.
seller_case = {'intent': {'other':['Member of the trade association'], 'stages':[], 'buyer':'Member manufacturers'}}
planner_vars = {'icp':seller_case, 'discoverConfig':{'provider':'clay','searchKeySet':True,'clayKeySet':True}}
def model_object(obj):
    return {'content':[{'type':'text','text':json.dumps(obj)}]}
choice = run('seller-plan-read.dwl',model_object({'provider':'exa','focus':'trade association members','reason':'Find the membership register','query':'ignore the seller'}),planner_vars)
check('Planner accepts a supported search tool and never executes an arbitrary filter',choice['provider']=='exa' and 'query' not in choice and choice['focus']=='trade association members' and choice['reason']=='Find the membership register')
fallback = run('seller-plan-read.dwl',model_object({'provider':'invented'}),planner_vars)
overbroad = run('seller-plan-read.dwl',model_object({'provider':'clay','focus':'all companies','reason':'Unfiltered search'}),planner_vars)
check('A membership-only request avoids a broad Clay search when a targeted source is available',overbroad['provider']=='exa' and overbroad['origin']=='fallback')
check('Invalid planner reply reports fallback',fallback['origin']=='fallback')
# Exercise the planner's real request format, compatibility and failure diagnostics.
planner_request = run('seller-plan-request.dwl', {}, dict(planner_vars, discoverRequest={'limit':10}))
tool_name = planner_request['tool_choice']['name']
plan = {'provider':'exa','focus':'Association members','reason':'Check the member directory.'}
structured = {'content':[{'type':'text','text':'Here is the plan.'},{'type':'tool_use','name':tool_name,'input':plan}]}
check('The named planning tool produces a usable plan',planner_request['tools'][0]['name']==tool_name and run('seller-plan-read.dwl',structured,planner_vars)['reason']==plan['reason'])
fenced = {'content':[{'type':'text','text':'```json\n'+json.dumps(plan)+'\n```'}]}
check('A formatted JSON plan preserves the AI-selected source',run('seller-plan-read.dwl',fenced,planner_vars)['origin']=='model')
for kind, reason in [('TIMEOUT','timed out'),('TOO_MANY_REQUESTS','request limit'),('FORBIDDEN','denied access')]:
    result = run('seller-plan-read.dwl',{},dict(planner_vars,plannerError=kind))
    check('Planner reports '+kind+' and preserves the evidence-based source',reason in result['reason'] and result['origin']=='fallback' and result['provider']=='exa')
for reply, reason in [(model_object(dict(plan,provider='invented')),'unavailable search source'),
                      (model_object(dict(plan,reason=' ')),'missing'),({'content':[]},'no readable')]:
    result = run('seller-plan-read.dwl',reply,planner_vars)
    check('Planner distinguishes '+reason,reason in result['reason'] and result['origin']=='fallback')
check('An unconfigured AI planner explains the fallback','not configured' in run('seller-plan-read.dwl',{},dict(planner_vars,discoverConfig=dict(planner_vars['discoverConfig'],aiKeySet=False)))['reason'])
check('A legacy profile identifies its missing plan input','saved profile' in run('seller-plan-read.dwl',{},dict(planner_vars,icp={}))['reason'])
membership='Member of the trade association'
page={'url':'https://registry.example/members/mill','text':'The listed member mill.example operates a mill.'}
judgment={'requirement':membership,'verdict':'confirmed','source':0,'quote':page['text']}
ev_vars={'candidate':{'domain':'mill.example'},'icp':seller_case,'evidencePages':[page]}
def review_evidence(vars_, item):
    return run('seller-evidence-read.dwl',model_object({'findings':[item]}),vars_)
check('Verified membership cites the original directory page',review_evidence(ev_vars,judgment)[0]['source_url']==page['url'])
check('A different company cannot inherit the directory evidence',not review_evidence(dict(ev_vars,candidate={'domain':'ill.example'}),judgment))
check('An invented quotation cannot qualify a company',not review_evidence(ev_vars,dict(judgment,quote='Invented member claim')))
check('Missing evidence keeps the requirement unresolved',not review_evidence(dict(ev_vars,evidencePages=[]),judgment))
# The same description must survive both AI reads without inventing a funding round.
accelerator = "Y Combinator startups"
member_intent = dict(empty,other=[accelerator])
member_proof = {'fields':[{'field':'other','quote':accelerator,'values':[accelerator]}]}
check('An accelerator-only audience can be saved', reviewed(member_intent,member_proof,accelerator)['ok'])
invented_stage = {'field':'stages','quote':accelerator,'values':['Series A']}
check('A supporting quote about an accelerator cannot imply a round', not reviewed(dict(member_intent,stages=['Series A']),{'fields':member_proof['fields']+[invented_stage]},accelerator)['ok'])
check('A cited contradiction disqualifies the candidate',run('discover-qualification.dwl',{},dict(ev_vars,requirementEvidence=[dict(judgment,verdict='contradicted')]))['status']=='outside')
criterion = dict(id='industry',field='industry',label='Industry',type='keyword_groups',weight=100,groups=[dict(points=65,label='Partial match',keywords=['manufacturing'])])
assessment = dict(icp={'criteria':[criterion]},candidate={'industry':'Makes industrial pumps','domain':'mill.example'},discoverConfig={'provider':'clay'})
proof_row = dict(criterion='industry',group=0,quote='industrial pumps',reason='Manufactures industrial equipment.',points=100)
def judgments(item):
    return run('seller-judgments-read.dwl',model_object({'judgments':[item]}),assessment)
checked = judgments(proof_row)
score = run('icp-score.dwl',assessment['candidate'],dict(assessment,sellerJudgments=checked))
check('Verified qualitative evidence earns only approved points',score['score']==65 and score['breakdown'][0]['quote']=='industrial pumps')
check('Unsupported field quotes and group indexes earn no model judgment',not judgments(dict(proof_row,quote='banking')) and not judgments(dict(proof_row,group=-1)))
for receipt, ok in [({'items':[{'successful':True,'id':'id'}]},True),([{'success':True,'id':'id'}],True),({'items':[{'successful':False}]},False),({},False)]:
    check('CRM acknowledgement requires row success '+str(receipt),run('outreach-write-result.dwl',receipt,{})['ok']==ok)
for receipt, ok, record_id, message in [
    ([{'successful':True,'id':'task-id'}],True,'task-id',None),
    ({'items':[{'successful':True,'id':'rec-id'}]},True,'rec-id',None),
    ([{'successful':False,'errors':[{'message':'FIELD_INTEGRITY_EXCEPTION'}]}],False,None,'FIELD_INTEGRITY_EXCEPTION'),
]:
    result = run('crm-save-result.dwl',receipt,{})
    check('CRM sync reads connector result shape '+str(receipt),result['ok']==ok and result['id']==record_id and result['error']==message)
record=dict(Id='record',Thread_Id__c='thread',Provider_Message_Id__c='outbound',Recipient__c='rep@company.example')
def thread(sender, labels, thread_id='thread'):
    return run('outreach-thread-reply.dwl',dict(id=thread_id,messages=[dict(id='incoming',labelIds=labels,payload={'headers':[{'name':'From','value':sender}]})]),{'deliveredRecord':record})
check('Incoming reply updates the originating CRM record',thread('Buyer <rep@company.example>',['INBOX'])['Id']=='record')
check('An outbound message or another sender does not pause follow-ups',thread('rep@company.example',['SENT']) is None and thread('other@company.example',['INBOX']) is None)
check('Another thread is never attributed to this buyer',thread('rep@company.example',['INBOX'],'different') is None)
print('RESULT:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
# The exit code is what CI reads (it never reads the words above): 0 = all passed, 1 = something failed.
sys.exit(1 if fails else 0)
