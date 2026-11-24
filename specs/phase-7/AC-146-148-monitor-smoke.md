# Phase 7 — Monitor alerts + production smoke test (AC-146–148)

**Goal:** When ARIA's monitor detects an action change or strengthening signal, it writes a
Salesforce Task so the rep sees it in their queue. An optional Slack webhook sends the same
alert. A production smoke test confirms the full system is working end-to-end after every
deploy.

**In scope:** `monitor.xml` Salesforce Task write on alert; Slack webhook (optional);
new `tests/smoke-test.py` end-to-end script; smoke test step in `deploy-mule.yml`.

**Out of scope:** Paging/on-call integration; alert deduplication beyond the existing
50-alert Object Store window; changing `watch-diff.dwl` alert detection logic.

**Assumptions — confirmed 2026-11-24:**
1. Salesforce Task written via existing `crm.xml` Salesforce connector — same credentials,
   no new auth.
2. Task `Subject` = alert message (≤ 255 chars); `Description` = evidence text;
   `ActivityDate` = today + 1 business day; `OwnerId` = account's Salesforce owner.
3. Slack webhook URL stored as `slack.webhookUrl` property — optional; if not set, no call,
   no error.
4. Smoke test runs against `ARIA_MULE_HOST` env var (CloudHub URL).

---

### AC-146: Salesforce Task written on monitor alert
- Seller case: Case 2 (Stockwise — signals changing)
- Scenario: `aria-watch-check-run` fires; `watch-diff.dwl` returns at least one alert (type `ready_now`, `verdict_changed`, or `signal_up`) for a watched account that has a Salesforce Account record
- Action: Monitor run completes
- Expected: One Salesforce Task created per alert with: `Subject` = alert message ≤ 255 chars, `Description` = evidence text, `ActivityDate` = today + 1 business day, `Status` = "Not Started", `OwnerId` = Account owner. Task write is best-effort — failure logs `WARN "ARIA monitor task write failed, correlation_id=..."` and continues to next alert.
- Must not: Create duplicate Tasks if the same alert fires on consecutive monitor runs within 24 hours; block the monitor run if Salesforce is unreachable
- Verification: DataWeave test on the Task builder DWL with fixtures for all 4 alert types; assert Subject ≤ 255 chars and ActivityDate is tomorrow
- Priority: Required
- Status: approved

---

### AC-147: Slack webhook on monitor alert (optional)
- Seller case: None (notification)
- Scenario: `slack.webhookUrl` is set; monitor alert fires
- Action: Monitor run completes; Slack HTTP POST attempted
- Expected: POST to `slack.webhookUrl` with body `{"text": "<alert message> — <account name>", "blocks": [{"type": "section", "text": {"type": "mrkdwn", "text": "*<account>*: <alert message>\n<evidence>"}}]}`. If `slack.webhookUrl` not set: no call made, no error. If Slack call fails: logs `WARN "ARIA monitor slack notify failed"` and continues.
- Must not: Log the webhook URL; block the monitor run on Slack failure; send if `slack.webhookUrl` is empty
- Verification: DataWeave test on Slack payload builder asserting block structure; MUnit test with mock HTTP asserting no call when property empty
- Priority: Could
- Status: approved

---

### AC-148: Production smoke test passes after every deploy
- Seller case: All 5
- Scenario: Mule app deployed to CloudHub; `aria-dev` Salesforce org connected
- Action: `python3 tests/smoke-test.py --host $ARIA_MULE_HOST` runs
- Expected: Script exits 0 after verifying: (1) `GET /health` returns `{"status": "ok"}`; (2) `POST /api/v1/ask` with `{"question": "Should we contact stockwise.com?", "account": "Stockwise"}` returns HTTP 200 with a non-empty `answer` field within 60s; (3) `GET /api/v1/crm/status` returns HTTP 200 with `{"configured": true}`; (4) `GET /api/v1/alerts` returns HTTP 200. Script exits 1 with a clear message if any check fails.
- Must not: Write to Salesforce during the smoke test; send any email; require a human to interpret the output
- Verification: `python3 tests/smoke-test.py --host $ARIA_MULE_HOST` exits 0 against CloudHub deployment; smoke test added as a step in `deploy-mule.yml` after deploy
- Priority: Required
- Status: approved
