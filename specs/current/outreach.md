# Current behaviour: outreach

> Mined by spec-miner from commit da43dd3 on 2026-11-20. Describes the code as it is, not as it should be.
> Sources: aria-mule/src/main/mule/outreach.xml, aria-mule/src/main/mule/main.xml (route only), aria-mule/src/main/mule/mcp.xml (draft_outreach reference only), aria-mule/src/main/resources/dw/{outreach-validate, outreach-evidence, outreach-config, outreach-model-request, outreach-check, outreach-response, account-brief, read-model-reply, add-usage}.dwl, tests/aria-dwtest.py (grep), README.md (grep)

### Requirement: Request validation before any external call
<!-- id: outreach-validate.dwl.aria-outreach-draft-http -->
<!-- enforced: outreach.xml:aria-outreach-draft-http / dw/outreach-validate.dwl -->
<!-- test: 0.8.0 outreach validate: tidies domain, tone lower-cased; 0.8.0 outreach validate: bad tone / bad domain rejected -->

`POST /api/v1/outreach/draft` SHALL parse the body with outreach-validate.dwl and, when `ok` is false, MUST return HTTP 400 `{error: "INVALID_REQUEST", message, correlation_id}` without calling Clay or the AI gateway. The body MUST have a JSON media type and be an object. `domain` is required and is tidied (trim, lower-case, strip `http(s)://`, `www.` and any path), then must match a domain regex and be at most 253 characters. Optional `profile` is lower-cased and must match `[a-z0-9][a-z0-9-]{1,39}`. Optional `persona` must be text of at most 80 characters. Optional `seller` must be text of at most 800 characters. `tone` defaults to `concise` and must be `concise`, `warm` or `direct` after lower-casing. Blank strings are treated as missing.

#### Scenario: Domain is tidied and tone lower-cased
- **WHEN** the body is `{"domain": "https://www.Stripe.com/pricing", "tone": "Warm"}` with Content-Type application/json
- **THEN** `vars.outreachRequest` is `{ok: true, domain: "stripe.com", tone: "warm", ...}`

#### Scenario: Bad tone
- **WHEN** `tone` is `"salesy"`
- **THEN** HTTP 400, `error: "INVALID_REQUEST"`, message "Field tone must be concise, warm or direct."

#### Scenario: Non-JSON content type
- **WHEN** the Content-Type does not contain `json`
- **THEN** HTTP 400 with message "Send a JSON body with Content-Type: application/json."

### Requirement: Configuration and seller pre-checks
<!-- id: outreach.xml.aria-outreach-run -->
<!-- enforced: outreach.xml:aria-outreach-run (first choice) -->
<!-- test: none -->

The shared flow `aria-outreach-run` SHALL check, in this order, before any lookup: (1) property `ai.gateway.apiKey` blank -> HTTP 503 `AI_NOT_CONFIGURED`; (2) property `clay.apiKey` blank -> HTTP 503 `CLAY_NOT_CONFIGURED`; (3) `seller` missing or shorter than 20 characters after trim -> HTTP 400 `SELLER_REQUIRED`. Each body includes `message` and `correlation_id`. Because the seller check is in the shared flow, it applies to both the REST and the MCP entry point; validation alone accepts a missing seller.

#### Scenario: Seller too short
- **WHEN** both keys are set and `seller` is `"We sell CRM"` (11 chars)
- **THEN** HTTP 400, `error: "SELLER_REQUIRED"`, and no Clay or AI call is made

#### Scenario: Missing AI key takes precedence
- **WHEN** `ai.gateway.apiKey` is blank and `seller` is also missing
- **THEN** HTTP 503 `AI_NOT_CONFIGURED` (not 400)

### Requirement: No email about an unverified company or unusable profile
<!-- id: outreach.xml.aria-outreach-run.brief -->
<!-- enforced: outreach.xml:aria-outreach-run (flow-ref aria-tool-icp-score, then choice on vars.icpResolve / vars.briefFit) -->
<!-- test: none -->

The flow SHALL call `aria-tool-icp-score` with `{name: "icp_score", query: domain, profile}`. If `vars.icpResolve.ok` is false it MUST return HTTP 404 when `vars.icpResolve.error == "ICP_PROFILE_NOT_FOUND"`, else 400, with `error` defaulting to `INVALID_ICP`. If the fit result's `found` is not true it MUST return HTTP 422 `{error: "ACCOUNT_NOT_VERIFIED", message}` and MUST NOT call the AI gateway or the buying-signals flow.

#### Scenario: Company not found in company data
- **WHEN** the ICP score result has `found: false`
- **THEN** HTTP 422, `error: "ACCOUNT_NOT_VERIFIED"`, no draft, no model call

#### Scenario: Unknown saved profile
- **WHEN** `profile` names a profile that does not exist (icpResolve error `ICP_PROFILE_NOT_FOUND`)
- **THEN** HTTP 404 with that error code

### Requirement: Account brief verdict
<!-- id: account-brief.dwl -->
<!-- enforced: outreach.xml:aria-outreach-run / dw/account-brief.dwl -->
<!-- test: 0.8.0 brief verdict: A + hot -> Great fit, reach out now; 0.8.0 brief verdict: A + one weak signal -> Great fit, wait; 0.8.0 brief verdict: A + nothing detected but unknowns -> timing unknown; 0.8.1 brief verdict: B + hot ...; 0.9.1 brief verdict: careers pages + being in the news ... is NOT hot -->

For a verified company the flow SHALL call `aria-tool-buying-signals` and build `vars.brief` deterministically. Fit: no numeric score -> `unknown`; tier A -> `strong`, B -> `mid`, C/D -> `weak`; with no tier, score >= 80 strong, >= 60 mid, else weak. Timing uses only `funding`, `hiring_surge`, `news_mentions`, `headcount_growth`: `unknown` if `clay_error` is set or none of them are present; `hot` if any detected one has strength >= 2; `unknown` if none detected and any is `not_available`; else `weak`. The label follows the fixed table in account-brief.dwl (e.g. strong+hot = "Great fit, reach out now", fit unknown = "Can't score", weak+weak = "Low priority"). The verdict does not gate drafting: an email is attempted for every verified company, whatever the label.

#### Scenario: Two weak signals are not hot
- **WHEN** tier B, detected timing signals all have strength 1
- **THEN** verdict label is "Good fit, wait"

### Requirement: Numbered evidence built by Mule only
<!-- id: outreach-evidence.dwl -->
<!-- enforced: outreach.xml:aria-outreach-run / dw/outreach-evidence.dwl -->
<!-- test: 0.8.0 outreach evidence: S1,S2 signals, F1,F2 facts (revenue had no points), P1,P2 pains; 0.8.1 outreach: tech_gaps is never used as email evidence ... -->

The evidence list SHALL be a flat array of `{id, kind, text, source_url?, as_of?}` in order: `S<n>` for brief signals with `status == "detected"`, non-blank string `evidence` and `signal != "tech_gaps"` (text `"<signal>: <evidence>"`, with `source_url` and `as_of`); then `F<n>` for fit breakdown rows with `points > 0` and non-null `value` (text `"<label or criterion>: <value>"`); then `P<n>` for up to 6 string ICP `pain_points`. Signals here come from `brief.signals` (all six, not only the four timing ones), so `website_traffic` can become an S item if detected with evidence.

#### Scenario: Revenue with no points is excluded
- **WHEN** the breakdown has employees (25 pts, "5,001-10,000"), revenue (0 pts, null), industry (20 pts)
- **THEN** ids are `S1, S2, F1, F2, P1, P2` and F1 text is "Employees: 5,001-10,000"

### Requirement: Model request content
<!-- id: outreach-model-request.dwl -->
<!-- enforced: outreach.xml:aria-outreach-run / dw/outreach-model-request.dwl, dw/outreach-config.dwl -->
<!-- test: 0.8.0 outreach request: evidence ids in prompt, URLs kept out, thinking disabled; 0.8.1 outreach: ... prompt forbids describing the data -->

The flow SHALL POST an Anthropic Messages body to `ARIA_Vercel_Gateway` path `/v1/messages` with headers `x-api-key` (from `ai.gateway.apiKey`) and `anthropic-version: 2023-06-01`, timeout `ai.outreach.timeoutMs`. The body uses `model` = `ai.outreach.model`, else `ai.model`, else `nvidia/nemotron-3.5-lightning-free`; `max_tokens` = `ai.outreach.maxTokens` clamped to 300-8000 (default 1500); `thinking: {type: "disabled"}` unless `ai.outreach.reasoning` is `on`; `temperature: 0.4`; `stream: false`. The user message includes prospect, verdict, SELLER, PERSONA and the evidence as `{id, kind, text}` only (no `source_url`, no `as_of`). The system prompt asks for one JSON object with `subject`, `body`, `claims`, `roles_to_target` and states the writing rules. On the second attempt the message MUST append "YOUR PREVIOUS DRAFT WAS REJECTED. Fix exactly these problems: " plus the previous guardrail errors.

#### Scenario: Source URLs stay out of the prompt
- **WHEN** evidence S1 has `source_url: "https://techcrunch.com/x"`
- **THEN** the user message contains `"S1"` but not `techcrunch`, and `thinking == {type: "disabled"}`

### Requirement: Guardrail checks on the draft
<!-- id: outreach-check.dwl -->
<!-- enforced: outreach.xml:aria-outreach-run / dw/outreach-check.dwl -->
<!-- test: 0.8.0 outreach check: grounded draft in a code fence passes all checks; ... invented number 900 is caught; ... a claim citing an unknown evidence id is caught; ... [First Name] placeholder is caught; ... non-JSON answer is caught; ... too-short body is caught -->

When the gateway returns 200, the flow SHALL run outreach-check.dwl on the joined text blocks of the reply. It extracts the substring from the first `{` to the last `}` and parses it as JSON; `ok` is true only when `errors` is empty. Errors are produced for: (a) no JSON object; (b) subject not 3-90 characters; (c) body not 40-180 words; (d) empty `claims` array; (e) any claim whose `evidence` is empty or contains an id not in the evidence list; (f) any number in subject or body (after removing `N-minute`-style phrases and commas) that is not a substring of the concatenated evidence text + `as_of` + seller + persona (commas removed); (g) any `[...]` (1-60 chars) or any `{{...}}` other than `{{first_name}}` / `{{sender_name}}` in subject or body. `checks` reports `json_layout`, `every_claim_cited`, `no_invented_numbers`, `no_unfilled_placeholders`, `length_ok`. Up to 3 `roles_to_target` with a string `role` are kept, with their evidence filtered to known ids; roles are never a reason to fail.

#### Scenario: Invented number
- **WHEN** the body says "$900M Series H" and no evidence/seller/persona text contains "900"
- **THEN** `ok: false`, `checks.no_invented_numbers: false`, an error names `900`

#### Scenario: Unknown evidence id
- **WHEN** a claim cites `["S9"]` and only S1, S2, F1, F2, P1, P2 exist
- **THEN** `ok: false`, `checks.every_claim_cited: false`

#### Scenario: Code-fenced JSON accepted
- **WHEN** the model wraps a valid draft in prose and a ```json fence
- **THEN** it is parsed and, if otherwise valid, `ok: true`

### Requirement: At most two model attempts, retry with reasons
<!-- id: outreach.xml.aria-outreach-run.foreach -->
<!-- enforced: outreach.xml:aria-outreach-run (foreach 1 to 2, vars.outreachDone) -->
<!-- test: none -->

The flow SHALL make at most two gateway calls. After a 200 reply it MUST stop when the guardrail passes and otherwise make the second call with the previous errors in the prompt. Token usage of every call MUST be summed into `vars.usage` (input_tokens, output_tokens; missing counts as 0). If any call returns a non-200 status the loop MUST stop and the response MUST be HTTP 502 `{error: "AI_PROVIDER_ERROR", provider_status, correlation_id}`, even if an earlier attempt produced a (failed) draft.

#### Scenario: First draft fails, second passes
- **WHEN** attempt 1 fails the guardrail and attempt 2 passes
- **THEN** HTTP 200 with the second draft; usage is the sum of both calls

#### Scenario: Provider error on the retry
- **WHEN** attempt 1 returns 200 but fails the guardrail and attempt 2 returns 429
- **THEN** HTTP 502, `error: "AI_PROVIDER_ERROR"`, `provider_status: 429`

### Requirement: Response shape and status
<!-- id: outreach-response.dwl -->
<!-- enforced: outreach.xml:aria-outreach-run / dw/outreach-response.dwl -->
<!-- test: none -->

After the loop (no provider failure) the flow SHALL return HTTP 200 when `vars.outreachCheck.ok` is true and HTTP 422 otherwise, with body `{domain, company, verdict, ok, draft, citations, roles_to_target, guardrail: {checks, errors, attempts}, evidence, model, usage, sent: false, correlation_id}`. When `ok` is false, `draft` MUST be null and `citations` MUST be `[]`; `roles_to_target`, `guardrail` and the full `evidence` (including source URLs) are still returned. Each citation is `{claim, evidence: [{id, kind, text, source_url, as_of}]}`.

#### Scenario: Still failing after the retry
- **WHEN** both attempts fail the guardrail
- **THEN** HTTP 422, `ok: false`, `draft: null`, `citations: []`, `guardrail.errors` lists the second attempt's problems, `sent: false`

### Requirement: Error handling
<!-- id: outreach.xml.aria-outreach-run.error-handler -->
<!-- enforced: outreach.xml:aria-outreach-run error-handler -->
<!-- test: none -->

An `ARIA:CLAY_FAILED` error SHALL produce HTTP 502 `{error: "CLAY_FAILED", message, correlation_id}`. Any other error SHALL be logged with step, error type and correlation id only, and produce HTTP 500 `{error: "INTERNAL_ERROR", step, correlation_id}`.

#### Scenario: Unexpected failure during the model call
- **WHEN** the gateway call times out (HTTP connector error) at step `outreach_model_call`
- **THEN** HTTP 500, `error: "INTERNAL_ERROR"`, `step: "outreach_model_call"`

### Invariant: Nothing is sent, saved or approved by this flow
<!-- enforced: outreach.xml (no email, SMTP, Salesforce or Object Store write operations); dw/outreach-response.dwl (sent: false) -->
<!-- test: none -->

The outreach flow has no connector that sends email or writes to Salesforce or an Object Store, and every success/422 response carries the literal `sent: false`. There is no approval state, draft id or persistence in this capability: a draft exists only in the HTTP/MCP response. Any review, edit, approval or Salesforce logging happens outside this flow.

### Invariant: Logs carry no domain, seller text or draft content
<!-- enforced: outreach.xml loggers -->
<!-- test: none -->

Every logger in outreach.xml writes only fixed text, attempt number, HTTP status, guardrail ok flag, step, error type and correlation id.

### Invariant: Evidence ids and sources come from Mule, never the AI
<!-- enforced: dw/outreach-evidence.dwl; dw/outreach-check.dwl (ids filter); dw/outreach-response.dwl (evById) -->
<!-- test: 0.8.0 outreach check: a claim citing an unknown evidence id is caught -->

Citation text, kind, source_url and as_of in the response are looked up from Mule's evidence list by id; the model only supplies ids, and passing drafts can only cite ids Mule issued.

### Invariant: Guardrail claims are self-declared
<!-- enforced: dw/outreach-check.dwl -->
<!-- test: none -->

The citation check only inspects the model's own `claims` array. The email `body` is never compared against `claims` or evidence text: a statement in the body that is not listed in `claims` passes, and a claim's `text` need not match the evidence it cites. Only numbers and placeholders are checked directly against the body/subject.

<!-- uncertainty: Number check is a substring test on the concatenated allowed text, so short numbers ("1", "20", "2026") almost always pass; a number like "69" passes because "694" is present. Test covers only the 900 case. -->
<!-- uncertainty: guardrail.attempts reads vars.outreachAttempt after the foreach. The loop always iterates twice (the choice only skips work), and Mule's handling of the counter variable after foreach is not visible in code, so attempts may report 2 (or 1) regardless of how many model calls were made. -->
<!-- uncertainty: Prompt rules not enforced deterministically: 60-140 word target (check allows 40-180), no exclamation marks, no buzzwords, "never mention signals/evidence/data", P items phrased as hypotheses, persona targeting, seller one-liner. Model reply stop_reason (e.g. max_tokens truncation) is not checked. -->
<!-- uncertainty: README line 3 claims "an approved email logged in Salesforce"; this flow has no approval step or Salesforce write. The source comment says a person "can then log it to Salesforce" (crm.xml, not read). -->
<!-- uncertainty: README line 15 says the guardrail "Rejects uncited claims"; it only rejects claims the model itself lists without valid ids (see invariant above). -->
<!-- uncertainty: The MCP draft_outreach tool builds vars.outreachRequest with mcp-outreach-request.dwl, not outreach-validate.dwl; its validation rules are not documented here. -->
<!-- uncertainty: The 422 response still returns the full evidence and roles_to_target from a failed draft; whether the UI shows unvetted roles is not visible here. -->
<!-- deferred: aria-mule/src/main/mule/icp.xml (aria-tool-icp-score, vars.icpResolve, found flag), signals.xml (aria-tool-buying-signals), ask.xml (ARIA_Vercel_Gateway config), mcp.xml + dw/mcp-outreach-request.dwl, crm.xml, aria-web UI for the draft/approve step -->
