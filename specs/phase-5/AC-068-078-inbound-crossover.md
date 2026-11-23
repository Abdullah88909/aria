# AC-068–078: Inbound crossover

**Approved:** 2026-11-23  
**Phase:** 5 — Inbound and crossover  
**Branch:** `feat/phase-5-inbound`

## Goal

When a demo request arrives, ARIA matches it to a Salesforce Account, holds any pending cold drafts
(Draft or Approved), and correctly labels the timeline when the email has already left. Race correctness
— not reply drafting or owner alerts — is the Phase 5 deliverable.

## In scope

- Domain extraction from sender email address
- Confident match (1 Account) vs ambiguous (0 or 2+)
- Hold classification: Draft / Approved → `OnHold`; Claimed / Dispatching / Delivered → `inbound_after_outbound`
- New `OnHold` value on `ARIA_Outreach__c.Status__c` picklist
- New `ARIA_Inbound_Request__c` Salesforce object (one record per inbound)
- New Mule endpoint `POST /api/v1/inbound/request` (validate → match → hold → SF write)
- DataWeave unit tests for all race paths
- `main.xml` routing

## Out of scope

- Reply draft generation (Phase 6)
- Owner alert / Slack notification
- Coordination decision UI ("proceed / merge / cancel")
- Time-to-first-response tracking
- Voided / Failed / Replied outreach (no action needed)

## Assumptions confirmed (2026-11-23)

1. The endpoint receives `{sender_email, message, received_at (ISO-8601)}` from both aria-web and
   Salesforce flows (via named credential). Same endpoint, different callers.
2. `Claimed` is treated as in-flight → `inbound_after_outbound`, not held. Rationale: Claimed means
   the dispatch lock is taken; intervening creates a concurrent-write race.
3. Each inbound gets its own `ARIA_Inbound_Request__c` record (not a field on ARIA_Recommendation__c),
   so reps can see the full inbound list in a Salesforce list view.

---

### AC-068: Domain extraction from sender email
- Seller case: Stockwise case 5 (ops lead submits demo request)
- Scenario: an inbound payload arrives with `sender_email`
- Action: `inbound-extract.dwl` runs
- Expected: everything after `@` is taken, lower-cased and trimmed: `"John.Smith@HarborAndPine.com"` →
  `{ok: true, domain: "harborandpine.com", sender_email, message, received_at}`. A missing or
  malformed address (no `@`, blank before `@`, blank after `@`) → `{ok: false, message}`.
  Subdomains are kept intact: `"john@mail.harborandpine.com"` → `"mail.harborandpine.com"`.
- Must not: strip subdomains; must not alter `message` or `received_at`
- Verification: `python3 tests/aria-dwtest.py` — valid email → correct domain; upper-case email →
  lower-cased; no `@` → `{ok:false}`; blank local part (`@example.com`) → `{ok:false}`;
  blank domain part (`john@`) → `{ok:false}`; subdomain preserved
- Priority: Required
- Status: approved

---

### AC-069: Confident vs ambiguous account match
- Seller case: Stockwise case 5
- Scenario: `inbound-match-result.dwl` receives a list of Salesforce Account rows from a
  `Website LIKE :pattern` query (same tidy logic as `crm-records.dwl`)
- Action: script classifies the match
- Expected: exactly 1 exact-domain match → `{match: "confident", account_id, account_name}`;
  0 exact matches → `{match: "ambiguous", reason: "no_account"}`;
  2+ exact matches → `{match: "ambiguous", reason: "multiple_accounts", count: N}`
- Must not: use the Account `Name` field for matching; treat a substring-only LIKE hit as confident
- Verification: `python3 tests/aria-dwtest.py` — 1 exact match, 0 matches, 2 exact matches, LIKE
  hit with no exact match → ambiguous
- Priority: Required
- Status: approved

---

### AC-070: Race 1 — hold outreach in Draft status
- Seller case: Stockwise case 5 (inbound arrives before cold draft is approved)
- Scenario: `inbound-hold-check.dwl` receives a list of `ARIA_Outreach__c` records for the matched
  domain; one record has `Status__c = "Draft"`
- Action: script runs
- Expected: `{action: "hold", records_to_hold: [{id, status: "Draft"}], records_after_send: []}`
- Must not: include records outside `{Draft, Approved}` in `records_to_hold`
- Verification: `python3 tests/aria-dwtest.py` — one Draft record → action=hold, records_to_hold
  has that record
- Priority: Required
- Status: approved

---

### AC-071: Race 2 — hold outreach in Approved status
- Seller case: Stockwise case 5 (inbound arrives after rep approved but before dispatch)
- Scenario: `inbound-hold-check.dwl` receives a list with one `Status__c = "Approved"` record
- Action: script runs
- Expected: `{action: "hold", records_to_hold: [{id, status: "Approved"}], records_after_send: []}`.
  When both Draft and Approved records exist for the same domain, both appear in `records_to_hold`.
- Must not: classify Approved as after-send
- Verification: `python3 tests/aria-dwtest.py` — one Approved record → hold; one Draft + one
  Approved → both in records_to_hold
- Priority: Required
- Status: approved

---

### AC-072: Race 3 — inbound after send (Claimed / Dispatching / Delivered)
- Seller case: Stockwise case 5 (cold email already in flight or delivered)
- Scenario: `inbound-hold-check.dwl` receives a record with `Status__c` in
  `{Claimed, Dispatching, Delivered}`
- Action: script runs
- Expected: `{action: "inbound_after_outbound", records_to_hold: [], records_after_send: [{id, status}]}`.
  When both a Draft and a Delivered record exist for the same domain, `action = "hold"` (hold wins),
  the Draft is in `records_to_hold`, the Delivered record is in `records_after_send`.
- Must not: set `action = "hold"` for Claimed/Dispatching/Delivered alone; must not place these
  records in `records_to_hold`
- Verification: `python3 tests/aria-dwtest.py` — Dispatching → inbound_after_outbound; Delivered →
  inbound_after_outbound; Claimed → inbound_after_outbound; mixed Draft+Delivered → action=hold,
  Draft in records_to_hold, Delivered in records_after_send
- Priority: Required
- Status: approved

---

### AC-073: Irrelevant statuses do not trigger hold or label
- Seller case: none
- Scenario: `inbound-hold-check.dwl` receives only records with `Status__c` in
  `{Voided, Replied, Failed, Unknown}`; or an empty list
- Action: script runs
- Expected: `{action: "none", records_to_hold: [], records_after_send: []}`
- Must not: surface Voided / Replied / Failed / Unknown records in either output list
- Verification: `python3 tests/aria-dwtest.py` — Voided only → action=none; empty list → action=none;
  Replied only → action=none
- Priority: Required
- Status: approved

---

### AC-074: `OnHold` status value added to `ARIA_Outreach__c`
- Seller case: none
- Scenario: `Status__c` picklist has no `OnHold` value
- Action: `Status__c.field-meta.xml` gains `<value><fullName>OnHold</fullName>…</value>` inserted
  after `Approved` in the existing list
- Expected: `sf project deploy start --source-dir aria-sf --target-org aria-dev` exits 0;
  existing records with other statuses are unaffected; the state machine comment in the XML is
  updated to include `OnHold`
- Must not: remove or reorder any existing picklist values
- Verification: deploy exits 0; `grep OnHold aria-sf/.../Status__c.field-meta.xml` matches
- Priority: Required
- Status: approved

---

### AC-075: `ARIA_Inbound_Request__c` object definition
- Seller case: Stockwise case 5
- Scenario: no `ARIA_Inbound_Request__c` object exists in `aria-sf/`
- Action: object metadata and fields are created under
  `aria-sf/force-app/main/default/objects/ARIA_Inbound_Request__c/`
- Expected: the object has these fields:
  `Account__c` (Lookup → Account, required),
  `Sender_Email__c` (Email, required),
  `Sender_Domain__c` (Text 253, required),
  `Message__c` (LongTextArea 32768),
  `Received_At__c` (DateTime, required),
  `Match_Type__c` (Picklist: `confident` | `ambiguous_no_account` | `ambiguous_multiple`, required),
  `Hold_Action__c` (Picklist: `hold` | `inbound_after_outbound` | `none`, required),
  `Held_Count__c` (Number 3,0),
  `Correlation_Id__c` (Text 100).
  `ARIA_Rep.permissionset-meta.xml` grants read/create on the object and all fields.
- Must not: create any field that stores a credential or full email body > 32768 chars
- Verification: `sf project deploy start --source-dir aria-sf --target-org aria-dev` exits 0
- Priority: Required
- Status: approved

---

### AC-076: Inbound endpoint routing and request validation
- Seller case: none
- Scenario: `main.xml` has no route for `POST /api/v1/inbound/request`
- Action: a new `when` branch routes to `aria-inbound-request-http`; the flow validates
  `sender_email` (required, must contain `@`) and `received_at` (required, non-blank), then checks
  `sf.clientId` / `sf.clientSecret`
- Expected: missing `sender_email` → 400 `INVALID_REQUEST`; `sender_email` with no `@` → 400
  `INVALID_REQUEST`; Salesforce not configured → 503 `SALESFORCE_NOT_CONFIGURED`; valid request →
  flow proceeds to match and hold steps
- Must not: alter any existing route; must not reach Salesforce on a 400 path
- Verification: `python3 tests/test_mule_graph.py` passes; route node
  `mule_route_post_api_v1_inbound_request` present in graph
- Priority: Required
- Status: approved

---

### AC-077: Hold written to Salesforce
- Seller case: Stockwise case 5
- Scenario: `inbound-hold-check.dwl` returned `action = "hold"` with records in `records_to_hold`
- Action: the Mule flow calls `salesforce:update` for each record in `records_to_hold`; then creates
  one `ARIA_Inbound_Request__c` record
- Expected: each `ARIA_Outreach__c` in `records_to_hold` receives `Status__c = "OnHold"`. One
  `ARIA_Inbound_Request__c` is created with `Account__c`, `Sender_Email__c`, `Sender_Domain__c`,
  `Received_At__c`, `Match_Type__c = "confident"`, `Hold_Action__c = "hold"`,
  `Held_Count__c = sizeOf(records_to_hold)`, `Correlation_Id__c`. HTTP 200
  `{match, action, held_count, account_id, inbound_id, correlation_id}`.
- Must not: update outreach records outside the matched domain; set `OnHold` on records in
  `records_after_send`; create more than one `ARIA_Inbound_Request__c` per call
- Verification: `python3 tests/aria-dwtest.py` — `inbound-hold-response.dwl` with mock save result
  builds correct 200 body with `held_count` and `inbound_id`
- Priority: Required
- Status: approved

---

### AC-078: Unexpected errors return a structured body
- Seller case: none
- Scenario: Salesforce connector raises during the match query or the hold update
- Action: the flow's `ANY` error handler fires
- Expected: HTTP 502 `{error: "SALESFORCE_ERROR", step, error_type, correlation_id}` — same pattern
  as `crm.xml` and `account-create.xml`; never Mule's raw exception text
- Must not: return an unstructured body or expose credentials
- Verification: error handler present in `inbound.xml` XML; existing gate pattern from
  `account-create.xml` applied
- Priority: Should
- Status: approved
