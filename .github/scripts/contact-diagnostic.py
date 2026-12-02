# Temporary read-only diagnostic: never print raw logs, tokens, or credentials.
import json, os, re, sys, urllib.request, urllib.parse, urllib.error
base = 'https://anypoint.mulesoft.com'
org = '7dbb34f3-b460-4a61-98c9-63133bedd5ab'
# Existing connected-app credentials are used only at their issuing service.
form = urllib.parse.urlencode({'grant_type':'client_credentials','client_id':os.environ['ANYPOINT_CLIENT_ID'],'client_secret':os.environ['ANYPOINT_CLIENT_SECRET']}).encode()
def call(path, token=None, data=None):
    headers = {'Authorization':'Bearer '+token} if token else {'Content-Type':'application/x-www-form-urlencoded'}
    try:
        with urllib.request.urlopen(urllib.request.Request(base+path, data=data, headers=headers), timeout=35) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        print('Platform request failed: HTTP', error.code)
        sys.exit(1)
token = call('/accounts/api/v2/oauth2/token', data=form)['access_token']
envs = call('/accounts/api/organizations/'+org+'/environments', token)
env = next(row['id'] for row in envs['data'] if row['name']=='Sandbox')
path = '/amc/application-manager/api/v2/organizations/'+org+'/environments/'+env+'/deployments'
apps = call(path, token)
rows = apps if isinstance(apps,list) else apps.get('items', apps.get('data', []))
app = next(row for row in rows if row['name']=='aria-mule-ma')
print('Deployment status:', app.get('status'), 'updated:', app.get('lastModifiedDate'))
path += '/'+app['id']
specs = call(path+'/specs', token)
rows = specs if isinstance(specs,list) else specs.get('items', specs.get('data', []))
print('Deployment found; specification count:', len(rows))
# Only current-version errors are relevant to this reproduction.
for spec in rows[:1]:
    print('Specification:', spec.get('version'), 'created:', spec.get('createdAt'))
    query = urllib.parse.urlencode({'length':1000,'descending':'true','logLevel':'ERROR'})
    logs = call(path+'/specs/'+spec['version']+'/logs?'+query, token)
    entries = logs if isinstance(logs,list) else logs.get('items',logs.get('data',[]))
    print('Error entries inspected:', len(entries))
    for entry in entries:
        message = entry.get('message','')
        print('Exception classes:', sorted(set(re.findall(r'[A-Za-z][A-Za-z0-9_.]*(?:Exception|Error)\b',message)))[:12])
        # Print only fixed labels and code locations, never payloads or error operands.
        for line in message.splitlines():
            if re.match(r'\s*(Message\s*:|Caused by:)',line):
                # Remove URLs, quoted values and token-like runs before emitting the error heading.
                safe = re.sub(r'https?://\S+', '[url]', line)
                safe = re.sub(r'"[^"]*"|[\x27][^\x27]*[\x27]', '[value]', safe)
                safe = re.sub(r'[A-Za-z0-9_+/=.-]{24,}', '[redacted]', safe)
                safe = re.sub(r'(?i)(key|secret|token|authorization)\s*[:=]\s*\S+', r'\1=[redacted]', safe)
                print('Error heading:', safe[:350])
            if re.match(r'\s*Error type\s*:',line):
                match = re.search(r':\s*([A-Z_]+:[A-Z_]+)',line)
                if match: print('Error type:',match.group(1))
            if re.match(r'\s*Element\s*:',line):
                print('Code location:',re.sub(r'[^A-Za-z0-9_/:. @()\[\]-]','',line)[:350])
        for signature in ['Unable to infer', 'Cannot coerce', 'Unable to resolve reference', 'Unexpected character', 'Invalid input', 'No such element', 'Could not find', 'STORE_NOT_AVAILABLE']:
            if signature in message: print('Error signature:',signature)
        # Media types identify a known DataWeave runtime failure without exposing values.
        print('Media types:',sorted(set(re.findall(r'application/(?:json|java|xml)|text/plain',message))))
        print('---')
