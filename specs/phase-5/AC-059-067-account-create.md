# AC-059–067: Save to Salesforce — POST /api/v1/account/create

**Approved:** 2026-11-22  
**Phase:** 5 — Inbound and crossover  
**Branch:** `feat/phase-5-inbound`

## Goal

A rep who sees a company in the discover results can save it to Salesforce as an Account in one click,
without re-running Clay. ARIA writes name, website, score and tier (whatever fields the discover result
already carries) to the `aria-dev` org.

## In scope

- New Mule endpoint `POST /api/v1/account/create` (routed in `main.xml`)
- Request validation (domain, company name, optional score/tier)
- Idempotent Account upsert by exact website domain
- Structured success (`{action, account_id, url, correlation_id}`) and error responses
- aria-web "Save to Salesforce" button on a discover result card, calling the endpoint

## Out of scope

- Clay re-fetch or buying-signals computation (data already in the discover result)
- Task creation (this is tracking, not outreach)
- Approval workflow
- Extending the discover response shape with broader firmographics (separate AC if needed)

## Assumptions — to confirm

1. The endpoint receives whatever fields aria-web has from the discover response: `domain`, `company`, and
   optionally `score`, `tier`. It does **not** receive raw Clay firmographics not already in the discover
   response (employee count, description). If broader firmographics should be saved, the discover response
   shape must be extended first.
2. No Task is created on save — this is a lightweight "I want to track this" action, not a full CRM sync.
3. The endpoint is called from aria-web only after a click (not by any MCP/agent tool).

---

### AC-059: Endpoint routing
- Seller case: none
- Scenario: `main.xml` has no route for `POST /api/v1/account/create`
- Action: `main.xml` choice block gains a branch for `POST /api/v1/account/create` → `aria-account-create-http`
- Expected: a valid request reaches the new flow; all other routes are unchanged
- Must not: alter any existing route in `main.xml`
- Verification: `python3 tests/test_mule_graph.py` passes; confirm the new branch is present in `main.xml`
- Priority: Required
- Status: approved

---

### AC-060: Request body validation
- Seller case: Stockwise case 1 (Harbor & Pine — a rep wants to track a discovered company)
- Scenario: a client posts to `POST /api/v1/account/create`
- Action: the flow validates the body
- Expected: `domain` must be a non-blank string that, after tidying (lower-case, trim, strip `http(s)://`,
  `www.`, path), fully matches `([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}`.
  `company` must be a non-blank string of at most 255 chars. Optional `score` (number or null) and
  `tier` (string ≤ 3 chars or null) are accepted. The first-failing rule returns
  400 `{error:"INVALID_REQUEST", message, correlation_id}`.
- Must not: reach Salesforce on a 400 path
- Verification: `python3 tests/aria-dwtest.py` with cases: missing domain → 400; bare IP domain → 400;
  domain `"HTTPS://WWW.Stripe.com/pricing"` → tidied to `"stripe.com"`; missing company → 400;
  company 256 chars → 400; valid body → `{ok:true, domain, company, score|null, tier|null}`
- Priority: Required
- Status: approved

---

### AC-061: Salesforce configuration gate
- Seller case: none
- Scenario: `sf.clientId` or `sf.clientSecret` is unset or `not-configured`
- Action: a valid body is submitted
- Expected: 503 `{error:"SALESFORCE_NOT_CONFIGURED", correlation_id}`; no Salesforce call is made
- Must not: attempt a Salesforce login when not configured
- Verification: `python3 tests/aria-dwtest.py` gate test with blank `sf.clientId`
- Priority: Required
- Status: approved

---

### AC-062: Idempotent upsert — same domain finds the existing Account
- Seller case: Stockwise case 1 (rep saves the same company twice)
- Scenario: a Salesforce Account with `Website` matching the submitted domain already exists
- Action: `POST /api/v1/account/create` with that domain
- Expected: the flow queries `Account WHERE Website LIKE :pattern`, finds the exact match using the same
  domain-tidy logic as `crm-records.dwl`, runs `salesforce:update` on it, and returns
  `{action:"updated", account_id, url, correlation_id}`. No new Account is created.
- Must not: create a second Account for the same domain; must not use `salesforce:create` when an exact match exists
- Verification: `python3 tests/aria-dwtest.py` upsert test with a mock SF query returning one exact-match row → action is `"updated"`
- Priority: Required
- Status: approved

---

### AC-063: Idempotent upsert — no existing Account creates one
- Seller case: Stockwise case 1 (first save of a newly discovered company)
- Scenario: no Salesforce Account exists for the submitted domain
- Action: `POST /api/v1/account/create`
- Expected: `salesforce:create` is called with
  `{Name: company, Website: domain, Rating: "Cold", Description: "ARIA discover – <date UTC yyyy-MM-dd>, score: <score|unknown>, tier: <tier|unknown>"}`.
  Reply is `{action:"created", account_id, url, correlation_id}`.
- Must not: write to any Salesforce org other than the one configured under the running Mule app's `sf.*`
  keys; never hard-code an org ID
- Verification: `python3 tests/aria-dwtest.py` upsert test with empty query result → action is `"created"`, payload matches shape
- Priority: Required
- Status: approved

---

### AC-064: Success response shape
- Seller case: none
- Scenario: Account save succeeds (create or update)
- Action: `POST /api/v1/account/create`
- Expected: HTTP 200 `{action:"created"|"updated", account_id:"<SF ID>", url:"<SF record URL>", correlation_id}`.
  `url` is `sf.tokenUrl` with `/services/oauth2/token` stripped, plus `/<account_id>`.
- Must not: return `account_id: null`; must not expose Salesforce credentials in the body
- Verification: DataWeave test on `account-create-save-result.dwl` with a mock save result `{successful:true, id:"001xx"}`
- Priority: Required
- Status: approved

---

### AC-065: Structured error on Salesforce failure
- Seller case: none
- Scenario: `salesforce:create` or `salesforce:update` returns `successful: false` or raises
- Action: the endpoint error handler fires
- Expected: `successful: false` → HTTP 502 `{error:"SALESFORCE_SAVE_FAILED", message:"<SF error message>", correlation_id}`.
  Any other raised error → HTTP 502 `{error:"SALESFORCE_ERROR", step:"<breadcrumb>", error_type:"<type>", correlation_id}`.
- Must not: return 200 or a body without `error` and `correlation_id` on failure; must not log the full SF error message (log only error type)
- Verification: `python3 tests/aria-dwtest.py` with mock save result `{successful:false, errors:[{message:"Insufficient permissions"}]}`
- Priority: Required
- Status: approved

---

### AC-066: aria-web "Save to Salesforce" button
- Seller case: Stockwise case 1
- Scenario: a discover result card is displayed in the aria-web console
- Action: rep clicks "Save to Salesforce" on a result row
- Expected: aria-web posts `{domain, company, score, tier}` to the Next.js route `/api/account/create`
  (which proxies to Mule), shows "Saved" with the SF record URL on success, and shows the error message
  on failure. The button is disabled while the request is in-flight (prevents double-submit).
- Must not: call the Mule endpoint more than once per click; must not send to any hardcoded Salesforce URL from the browser
- Verification: manual test in aria-web dev server (port 3005): click Save on a mock result, observe
  network tab shows one POST, response body has `action` and `account_id`
- Priority: Required
- Status: approved

---

### AC-067: Rollback — Mule endpoint unreachable leaves aria-web graceful
- Seller case: none
- Scenario: the Mule endpoint is unreachable (rollback or crash)
- Action: rep clicks "Save to Salesforce"
- Expected: aria-web shows a human-readable error ("Could not save — please try again"); the discover
  results remain visible; no unhandled rejection in the browser console
- Must not: crash or blank the discover panel
- Verification: in dev, point the Next.js route at a non-existent URL and confirm the error state renders
- Priority: Should
- Status: approved
