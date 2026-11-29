# Phase 7 — Tavily HTTP → MCP migration (AC-118–121)

> **Superseded by Phase 7b AC-156-158** (`specs/phase-7b/AC-156-158-exa-swap.md`).
> Decision: Exa replaces Tavily via direct REST (`api.exa.ai`). MCP transport was not adopted
> because no Anypoint-listed Exa MCP server exists. See `docs/adr/0005-exa-transport.md`.

**Goal:** Replace ARIA's direct Tavily HTTP connector with the MCP client connector. Both
callers (`ask.xml`, `signals.xml`) are unchanged. The output contract and error types are
preserved — nothing downstream knows the transport changed.

**In scope:** `tools.xml` config and `aria-tool-web-search` flow; `web-search-request.dwl`
input mapping to MCP tool schema; `pom.xml` MCP client dependency confirmation.

**Out of scope:** `web-search-response.dwl` (unchanged); `signals.xml` and `ask.xml` callers
(unchanged); Clay HTTP connector (stays as-is).

**Assumptions — confirmed 2026-11-24:**
1. Tavily MCP server at `mcp.tavily.com` exposes a tool accepting: `query`, `topic`,
   `start_date`, `search_depth`, `max_results`, `include_published_date`, `include_answer`,
   `include_raw_content`, `include_images`. Tool name to verify at build time.
2. Auth is passed as Bearer token in MCP connection config using `search.apiKey` property.
3. Streamable HTTP transport used (not SSE).
4. MCP tool result wraps results in a `content` field — `web-search-response.dwl` updated
   to unwrap it, keeping the same output shape.

---

### AC-118: MCP client config replaces Tavily HTTP config
- Seller case: None (infrastructure)
- Scenario: `tools.xml` is loaded by the Mule runtime
- Action: Runtime initialises all connectors
- Expected: `ARIA_Tavily_Search` HTTP request config is removed; an `mcp:client-config` named `ARIA_Tavily_MCP` is present, pointing at `mcp.tavily.com`, using Streamable HTTP transport, with `search.apiKey` passed as the Bearer auth token
- Must not: Leave any reference to `api.tavily.com` in `tools.xml`; expose `search.apiKey` in a log line
- Verification: `mvn -B -ntp package` exits 0; grep for `api.tavily.com` in `tools.xml` returns no matches
- Priority: Required
- Status: approved

---

### AC-119: web_search tool call uses mcp:call-tool
- Seller case: Case 1 (Stockwise ask)
- Scenario: `aria-tool-web-search` is called with `vars.toolCall.query` set
- Action: The flow executes a search
- Expected: The `http:request POST /search` block is replaced with `mcp:call-tool` referencing `ARIA_Tavily_MCP`; tool input parameters match existing `web-search-request.dwl` fields (query, topic, start_date, search_depth="basic", max_results=5); response shaped by `web-search-response.dwl` produces a list of `{title, url, snippet, published_date}` with at most 5 entries and snippet ≤ 500 chars
- Must not: Change the output shape seen by `ask.xml` or `signals.xml`
- Verification: Existing DataWeave tests for `web-search-response.dwl` pass unchanged; `python3 tests/aria-dwtest.py` exits 0
- Priority: Required
- Status: approved

---

### AC-120: Error types preserved on MCP failures
- Seller case: None (resilience)
- Scenario: `mcp:call-tool` fails — MCP server unreachable, auth rejected, or rate limit hit
- Action: The error propagates up from the MCP connector
- Expected: `try/error-handler` in `aria-tool-web-search` catches MCP errors and raises `ARIA:SEARCH_FAILED` (unreachable/timeout) or `ARIA:SEARCH_NOT_CONFIGURED` (missing key) — same types as today; `ask.xml` and `signals.xml` error handlers need no changes
- Must not: Let a raw `MCP:*` error type escape to callers; change the HTTP status codes returned to the rep
- Verification: MUnit test injecting an MCP connection failure asserts `ARIA:SEARCH_FAILED` is raised
- Priority: Required
- Status: approved

---

### AC-121: Both callers work without change
- Seller case: Case 1 and Case 2
- Scenario: `ask.xml` triggers a `web_search` tool call; `signals.xml` triggers `aria-signal-search` for buying signals
- Action: Both flows call `aria-tool-web-search` as today
- Expected: Neither `ask.xml` nor `signals.xml` requires any edit; `python3 tests/aria-dwtest.py` exits 0 with no fixture changes; `mvn -B -ntp package` exits 0
- Must not: Require callers to pass a new variable or handle a new error type
- Verification: `python3 tests/aria-dwtest.py` exits 0; full test suite green
- Priority: Required
- Status: approved
