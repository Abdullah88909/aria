# Current behaviour: crm

> Mined by spec-miner from commit da43dd3 on 2026-11-20. Describes the code as it is, not as it should be.
> Sources: aria-mule/src/main/mule/crm.xml, aria-mule/src/main/mule/main.xml (routing only),
> aria-mule/src/main/resources/dw/crm-sync-validate.dwl, dw/crm-records.dwl, dw/crm-save-result.dwl,
> dw/account-brief.dwl, dw/icp-tool-result.dwl (`found` only), aria-mule/src/main/mule/icp.xml (icpResolve only),
> aria-web/app/api/crm/sync/route.ts (caller only), tests/aria-dwtest.py, README.md (claims only).

### Requirement: Routing of the two CRM endpoints
<!-- id: main.aria-main-http -->
<!-- enforced: main.xml:aria-main-http (choice on attributes.method + attributes.requestPath) -->
<!-- test: none -->

The single HTTP listener SHALL route `GET /api/v1/crm/status` to `aria-crm-status-http` and
`POST /api/v1/crm/sync` to `aria-crm-sync-http`. The HTTP status SHALL be `vars.httpStatus`, defaulting
to 200 (500 on the error response). Access control at this layer is only whatever API Manager policy is
attached via autodiscovery to `aria-main-http`; no policy is defined in the repo code.

#### Scenario: Sync routed
- **WHEN** a client sends `POST /api/v1/crm/sync`
- **THEN** `aria-crm-sync-http` runs and the reply status is the `httpStatus` it set (or 200)

### Requirement: Status reports configuration and connectivity
<!-- id: crm.aria-crm-status-http -->
<!-- enforced: crm.xml:aria-crm-status-http -->
<!-- test: none -->

The status flow SHALL treat Salesforce as configured only when both `sf.clientId` and `sf.clientSecret`
are non-empty and not `not-configured` after trimming. When not configured it SHALL return 200
`{configured:false, connected:false, message, correlation_id}`. When configured it SHALL run
`SELECT Name FROM Organization LIMIT 1`; on success return 200 `{configured:true, connected:true, org_name}`,
and on ANY error return 200 `{configured:true, connected:false, error:<errorType.identifier>, message}`
and log only the error type at WARN. `sf.tokenUrl` is not checked for configuredness.

#### Scenario: Not configured
- **WHEN** `sf.clientSecret` is `not-configured`
- **THEN** 200 with `configured:false, connected:false`; no Salesforce call is made

#### Scenario: Login fails
- **WHEN** credentials are set but the OAuth login fails
- **THEN** 200 with `configured:true, connected:false, error:<identifier>`

### Requirement: Sync request body validation
<!-- id: crm-sync-validate.dwl -->
<!-- enforced: crm.xml:aria-crm-sync-http -> dw/crm-sync-validate.dwl -->
<!-- test: none -->

The sync flow MUST reject with 400 `{error:'INVALID_REQUEST', message}` when: the media type does not
contain `json`; the body is not a JSON object; `domain` is not a string or, after tidying (lower-case,
trim, strip `http(s)://`, strip `www.`, drop path), does not fully match
`([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}`; `profile` is a non-blank string not matching
`[a-z0-9][a-z0-9-]{1,39}` after lower-casing; `outreach` is present but `subject` or `body` is not a
non-empty trimmed string; or `subject` > 255 / `body` > 5000 characters. Checks run in that order and
only the first failure is reported. On success it SHALL yield `{ok:true, domain, profile|null, outreach|null}`.

#### Scenario: Domain tidied
- **WHEN** body is `{"domain":"HTTPS://www.Stripe.com/pricing"}` with `Content-Type: application/json`
- **THEN** `vars.crmRequest.domain == "stripe.com"`

#### Scenario: Oversized outreach
- **WHEN** `outreach.subject` is 256 characters
- **THEN** 400 `INVALID_REQUEST` and nothing is called downstream

### Requirement: Configuration gates before any lookup
<!-- id: crm.aria-crm-sync-http.config-gates -->
<!-- enforced: crm.xml:aria-crm-sync-http (choice after validation) -->
<!-- test: none -->

After a valid body, the flow SHALL return 503 `{error:'SALESFORCE_NOT_CONFIGURED'}` when either
`sf.clientId` or `sf.clientSecret` is empty or `not-configured`, else 503 `{error:'CLAY_NOT_CONFIGURED'}`
when `clay.apiKey` is blank. Validation (400) is checked before these gates.

#### Scenario: Clay key missing
- **WHEN** Salesforce is configured and `clay.apiKey` is empty
- **THEN** 503 `CLAY_NOT_CONFIGURED`; no ICP, signals or Salesforce calls

### Requirement: Only verified companies are written
<!-- id: crm.aria-crm-sync-http.verify -->
<!-- enforced: crm.xml:aria-crm-sync-http -> flow aria-tool-icp-score, dw/icp-tool-result.dwl -->
<!-- test: none -->

The flow SHALL score the domain via `aria-tool-icp-score` with `{name:'icp_score', query:domain, profile}`.
If `vars.icpResolve.ok` is false it SHALL return 404 when `error == 'ICP_PROFILE_NOT_FOUND'`, else 400,
with `{error: icpResolve.error (default 'INVALID_ICP'), message}`. If the ICP result's `found` is not true
(Clay has no company, or returned a different company) it SHALL return 422 `{error:'ACCOUNT_NOT_VERIFIED'}`
and MUST NOT call Salesforce.

#### Scenario: Unknown profile
- **WHEN** `profile` is `nosuch` and no saved ICP has that name
- **THEN** 404 `ICP_PROFILE_NOT_FOUND`

#### Scenario: Clay cannot find the company
- **WHEN** Clay returns no match for the domain
- **THEN** 422 `ACCOUNT_NOT_VERIFIED`; no Salesforce query or write

### Requirement: Verdict is computed deterministically from fit and timing
<!-- id: account-brief.dwl -->
<!-- enforced: crm.xml -> flow aria-tool-buying-signals, dw/account-brief.dwl -->
<!-- test: 0.8.0 brief verdict: A + hot -> Great fit, reach out now; 0.8.0 brief verdict: A + one weak signal -> Great fit, wait; 0.8.0 brief verdict: A + nothing detected but unknowns -> timing unknown; 0.8.1 brief verdict: B + hot -> Good fit, ... -->

For verified companies the flow SHALL fetch buying signals and build `vars.brief`. Fit SHALL be
`unknown` (no numeric score), `strong` (tier A, or no tier and score >= 80), `mid` (tier B, or 60-79),
else `weak`. Timing considers only `funding`, `hiring_surge`, `news_mentions`, `headcount_growth`:
`unknown` if `clay_error` is set or none present; `hot` if any detected with strength >= 2; `unknown`
if none detected and some `not_available`; else `weak`. The label follows the fixed fit x timing table
(e.g. strong+hot = "Great fit, reach out now", fit unknown = "Can't score", weak+weak = "Low priority").

#### Scenario: Tier A with strong funding
- **WHEN** score 86, tier A, funding detected strength 3
- **THEN** `verdict = {label:"Great fit, reach out now", fit:"strong", timing:"hot"}`

### Requirement: Account matching by exact website domain
<!-- id: crm-records.dwl.match -->
<!-- enforced: crm.xml:aria-crm-sync-http (salesforce:query) + dw/crm-records.dwl -->
<!-- test: none -->

The flow SHALL query `SELECT Id, Name, Website FROM Account WHERE Website LIKE :pattern ORDER BY
LastModifiedDate DESC LIMIT 10` with bound parameter `pattern = '%' ++ domain ++ '%'`. Of the returned
rows, only those whose `Website`, tidied the same way as the request domain, equals the domain exactly
SHALL count as matches. Name, External ID and any other field MUST NOT be used for matching. If at least
one exact match exists, the first one (the most recently modified among the 10 returned) SHALL be the
target and `accountAction = 'update'`; otherwise `accountAction = 'create'`. `duplicates` SHALL be the
number of exact matches and is returned as `account.duplicates_found`; multiple matches are not an error.

#### Scenario: Two exact matches
- **WHEN** two Accounts have Website `https://www.stripe.com/` and `stripe.com`
- **THEN** the more recently modified one is updated and `duplicates_found = 2`; the other is untouched

#### Scenario: Substring-only match
- **WHEN** the only LIKE hit is Website `notstripe.com` for domain `stripe.com`
- **THEN** it is discarded and a new Account is created

### Requirement: Account write content
<!-- id: crm-records.dwl.account -->
<!-- enforced: dw/crm-records.dwl; crm.xml salesforce:update / salesforce:create type="Account" -->
<!-- test: none -->

Rating SHALL be `Hot` when fit is strong or mid AND timing is hot; `Warm` when fit is strong or mid OR
timing is hot; else `Cold`. On update the flow SHALL send exactly `{Id, Rating}` (Name and Description of
an existing Account are never overwritten). On create it SHALL send `{Name: brief.company default domain,
Website: domain, Rating, Description: summary}`, where summary is the dated (UTC `yyyy-MM-dd`) verdict,
fit score/tier/profile, fit breakdown lines, timing, and one line per detected signal (all signal types,
with strength, evidence and source URL) or a "No buying signals detected" line.

#### Scenario: Weak fit, hot timing
- **WHEN** verdict fit `weak`, timing `hot`
- **THEN** Rating `Warm`

#### Scenario: Existing account
- **WHEN** an exact match exists
- **THEN** `salesforce:update` receives `[{Id:<match Id>, Rating}]` only

### Requirement: Task is always created after a successful Account save
<!-- id: crm-records.dwl.task -->
<!-- enforced: dw/crm-records.dwl; crm.xml salesforce:create type="Task" -->
<!-- test: none -->

When the Account save succeeds, the flow SHALL create one Task with `WhatId` = saved Account id,
`Subject` = "ARIA: <verdict label> - <company or domain>" cut to 255, `Description` = the summary plus,
if `outreach` was sent, "APPROVED EMAIL" with its subject and body, cut to 32000, `Status: 'Not Started'`,
`Priority: 'High'` when timing is hot else `'Normal'`, `ActivityDate` = today (UTC). A Task is created on
every successful call, for both create and update.

#### Scenario: Approved email attached
- **WHEN** the request carries `outreach {subject, body}` and the Account saves
- **THEN** the Task Description ends with the approved subject and body

### Requirement: Save results and response codes
<!-- id: crm-save-result.dwl -->
<!-- enforced: crm.xml:aria-crm-sync-http + dw/crm-save-result.dwl -->
<!-- test: none -->

Each save result SHALL be read as `ok = items[0].successful default payload.successful default false`,
`id = items[0].id`, `error = items[0].errors[0].message`. If the Account save is not ok the flow SHALL
return 502 `{error:'SALESFORCE_SAVE_FAILED', object:'Account', message:<Salesforce message>}` and create no
Task. Otherwise it SHALL return 200 if the Task saved, else 207, with body `{account:{id, action, rating,
url, duplicates_found}, task:{id, ok, error, url|null}, verdict, correlation_id}`. Record URLs SHALL be
`sf.tokenUrl` with `/services/oauth2/token...` stripped, plus `/` + id.

#### Scenario: Task rejected
- **WHEN** the Account updates but Salesforce rejects the Task
- **THEN** 207 with `task.ok:false, task.error:<message>, task.url:null`; the Account change stays

### Requirement: Unexpected errors map to safe 502 bodies
<!-- id: crm.aria-crm-sync-http.error-handler -->
<!-- enforced: crm.xml:aria-crm-sync-http error-handler -->
<!-- test: none -->

An `ARIA:CLAY_FAILED` error SHALL return 502 `{error:'CLAY_FAILED'}`. Any other error (connector login
failure, API limits, a raised save error, or an error from the ICP/signals sub-flows) SHALL be logged at
ERROR with step and error type only and return 502 `{error:'SALESFORCE_ERROR', step, error_type}`, where
`step` is the last breadcrumb (`crm_validate`, `crm_brief`, `crm_match`, `crm_account`, `crm_task`).

#### Scenario: Token expired mid-write
- **WHEN** `salesforce:create` for the Task raises a connectivity error
- **THEN** 502 `SALESFORCE_ERROR, step:'crm_task'`; the already-saved Account is not rolled back

### Invariant: No string-built SOQL
<!-- enforced: crm.xml salesforce:query with salesforce:parameters -->
<!-- test: none -->

The Account lookup uses a bound `:pattern` parameter; the only other query is a constant. The domain is
also constrained by the validation regex before it reaches the query.

### Invariant: Writes are not idempotent and not transactional
<!-- enforced: crm.xml:aria-crm-sync-http (no dedupe key, no Object Store, no rollback) -->
<!-- test: none -->

Every successful call creates a new Task, so retries create duplicate Tasks. Account creation has no
external ID or lock: two concurrent calls for a new domain can both see no match and create two
Accounts. A retry after a create that succeeded but timed out will normally find the new Account by
Website and update it. A failed Task never rolls back the Account write.

### Invariant: Logs carry no company data or secrets
<!-- enforced: crm.xml loggers -->
<!-- test: none -->

Loggers print only correlation id, step, account action, task ok flag and error type; the client
secret is only compared, never logged. Salesforce error messages are returned to the caller (502/207).

### Invariant: Mule does not authenticate the human who triggers a write
<!-- enforced: crm.xml / main.xml (absence of any user check) -->
<!-- test: none -->

`aria-crm-sync-http` checks no user identity, role or approval token. Any caller that passes the API
Manager policy on `aria-main-http` can write to Salesforce. The "only a person can write" rule rests on the
aria-web route `/api/crm/sync` being called after a click, and on the MCP flows not routing to crm.

<!-- uncertainty: README ("Only a person can trigger it"; "AI agents ... cannot write to Salesforce") and the crm.xml header comment claim people-only writes; no code in aria-mule enforces it. Any holder of API client credentials can POST /api/v1/crm/sync directly. -->
<!-- uncertainty: Matching takes only 10 LIKE rows by LastModifiedDate before exact filtering; if more than 10 Websites contain the domain as a substring (e.g. stripe.com.au, notstripe.com), an exact match can be missed and a duplicate Account created. Websites stored with ports or uppercase paths are tidied, but other formats (e.g. "stripe.com " in odd fields) are not verified. -->
<!-- uncertainty: Ambiguous matches (duplicates_found > 1) silently update the most recent one; no warning other than the count. -->
<!-- uncertainty: The generic ANY handler labels every non-Clay failure SALESFORCE_ERROR, including failures in the ICP/signals steps (step=crm_brief). -->
<!-- uncertainty: crm-records.dwl lists vars.outreachEvidence as an optional input but never reads it. -->
<!-- uncertainty: Mule accepts profile "default" as a profile name; aria-web strips it before calling. Behaviour of Mule with profile "default" depends on icp.xml (not mined). -->
<!-- uncertainty: Whether the Salesforce connector raises (→ ANY handler, 502 SALESFORCE_ERROR) or returns successful=false (→ 502 SALESFORCE_SAVE_FAILED / 207) for record-level errors is connector behaviour not visible in the repo. -->
<!-- deferred: aria-mule/src/main/mule/icp.xml (beyond icpResolve), signals.xml, dw/icp-tool-result.dwl (beyond found), dw/signals-tool-result.dwl, config/cloud.yaml, API Manager policy configuration, notes/SALESFORCE-SETUP.md -->
