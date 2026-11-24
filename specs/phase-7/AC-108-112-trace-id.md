# Phase 7 — Trace ID end-to-end (AC-108–112)

**Goal:** Every ARIA run is identifiable by its Mule `correlationId`. It is surfaced to the
caller as a response header, forwarded to Anthropic, written to CRM records, and queryable
from logs — so the full timeline for one account run is reconstructable without instrumenting
new IDs.

**In scope:** HTTP response header; Anthropic request header; CRM field write;
log-timeline reconstruction test; Salesforce milestone event record (Should).

**Out of scope:** Agentforce "why did this move" UI; funnel/Tableau report; Slack alert;
scheduled eval trace IDs. (All later ACs in this phase.)

**Assumptions — confirmed 2026-11-24:**
1. Mule's auto-generated `correlationId` is the trace ID. No new UUID generated at entry point.
2. `ARIA_Trace_ID__c` text(36) field added to ARIA_Recommendation__c and Task. Description field not used.
3. CloudHub 2.0 log retention (7 days) is sufficient; ARIA_Trace_Event__c is a "Should".

---

### AC-108: Trace ID in HTTP response header
- Seller case: None (infrastructure)
- Scenario: Any ARIA HTTP route (`/api/v1/ask`, `/api/v1/crm/sync`, `/api/v1/signals`, `/api/v1/account/create`, `/api/v1/inbound`) receives a request
- Action: Mule processes the request and returns any response (200, 4xx, 5xx)
- Expected: Response includes header `X-Aria-Trace-ID: <correlationId>` whose value matches the `correlation_id` field in the response body and the log line for the same request
- Must not: Return two different trace ID values for the same request; add the header to health-check (`/health`) responses
- Verification: MUnit test on the HTTP listener global config asserting the response header is present on both success and error responses
- Priority: Required
- Status: approved

---

### AC-109: Trace ID forwarded to Anthropic API
- Seller case: None (infrastructure)
- Scenario: `ask.xml` reaches the `http:request` block that calls `api.anthropic.com`
- Action: The outbound model call executes (round 1 or any subsequent round)
- Expected: The outbound request includes header `X-Aria-Trace-ID: <correlationId>`
- Must not: Include the ARIA API key, any secret value, or account PII in the trace header
- Verification: MUnit test that mocks the Anthropic HTTP connection and asserts the outbound headers map contains `X-Aria-Trace-ID`
- Priority: Required
- Status: approved

---

### AC-110: Trace ID on Salesforce CRM writes
- Seller case: Case 1 (Stockwise sync)
- Scenario: `crm.xml` upserts an ARIA_Recommendation__c record or Task for an account
- Action: The Salesforce write executes
- Expected: The upserted record's `ARIA_Trace_ID__c` field (text 36) contains the correlationId that appears in the log line for the same sync request
- Must not: Fail the write if `ARIA_Trace_ID__c` is missing from the target org — log WARN and continue
- Verification: `crm-recommendation.dwl` DataWeave test with a fixture asserting the output object contains a non-empty `ARIA_Trace_ID__c` key
- Priority: Required
- Status: approved

---

### AC-111: Log timeline reconstructible by trace ID
- Seller case: Case 1 (Stockwise ask)
- Scenario: One `POST /api/v1/ask` request runs end-to-end in the test harness (received → model round → tool call → answered)
- Action: Filter test log output for `correlation_id=<id>`
- Expected: Exactly 4 or more distinct log lines found in ascending time order: one containing `"ARIA ask received"`, at least one `"ARIA model call"`, at least one tool log, and one `"ARIA ask answered"` — all sharing the same `correlation_id` value
- Must not: Two different correlation_id values appear in log lines for one logical ask run
- Verification: New test in `tests/aria-dwtest.py` (or a companion script) that replays a fixture, captures log output, parses `correlation_id=...` tokens, and asserts the 4-milestone pattern
- Priority: Required
- Status: approved

---

### AC-112: ARIA_Trace_Event__c milestone record
- Seller case: None (observability)
- Scenario: `ask.xml` or `crm.xml` crosses a milestone: `ask_received`, `model_call`, `tool_call`, `crm_write`, `ask_answered`
- Action: The milestone fires
- Expected: One ARIA_Trace_Event__c record is written with fields: `Trace_ID__c` (correlationId), `Event_Type__c` (one of the 5 enum values), `Account_Name__c`, `Event_Timestamp__c`, `Extra__c` (JSON blob, truncated at 500 chars). The write is fire-and-forget (async or best-effort).
- Must not: A write failure blocks or delays the main ask/crm flow; propagate the error past the error handler
- Verification: DataWeave test on the event-record builder DWL with a fixture covering all 5 event types; assert required fields present and `Extra__c` ≤ 500 chars
- Priority: Should
- Status: approved
