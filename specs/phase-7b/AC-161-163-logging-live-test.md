## Goal

Every external service call logs HTTP status and latency. One summary line at the end of aria-crm-sync-http. Live-test checklist in HANDOFF.md.

### AC-161: Each instrumented HTTP call logs status and latency
- Seller case: none
- Scenario: aria-tool-web-search, aria-tool-apollo-research, or aria-pipeline-analysis-ai executes
- Action: HTTP call completes (200 or error)
- Expected: one INFO line — `ARIA svc=<name> status=<N|"error"> latency_ms=<N> ok=<true|false> correlation_id=<id>`
- Must not: log API key, request body, or query text
- Verification: CloudHub log grep for `ARIA svc=exa`, `svc=apollo`, `svc=anthropic` shows latency_ms and ok fields
- Priority: Required
- Status: approved

### AC-162: aria-crm-sync-http emits one summary log line at the end
- Seller case: Stockwise case 1
- Scenario: full CRM sync completes
- Action: flow reaches final set-payload
- Expected: one INFO line — `ARIA crm_sync_summary icp=<pass|fail> signals=<pass|fail> apollo=<pass|skip> ai=<pass|skip|fail> sf=<pass|fail> correlation_id=<id>`
- Must not: appear before Account and Task are written
- Verification: CloudHub log grep for `ARIA crm_sync_summary` shows one line per request
- Priority: Required
- Status: approved

### AC-163: signals.xml exa_calls fix + HANDOFF.md live-test checklist
- Seller case: none
- Scenario: signals.xml still logs tavily_calls after Exa swap
- Action: update log lines; add live-test section to HANDOFF.md
- Expected: signals.xml logs exa_calls=; HANDOFF.md has Live test section with keys, curl command, log lines to check
- Must not: change any signals.xml logic
- Verification: grep tavily_calls aria-mule/src/main/mule/signals.xml returns nothing; HANDOFF.md contains curl command
- Priority: Required
- Status: approved
