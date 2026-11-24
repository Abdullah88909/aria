# Phase 7 — Apollo.io MCP integration (AC-122–126)

**Goal:** Add Apollo.io as a new MCP tool in ARIA. It gives the research pass decision-maker
contacts, tech stack, and funding data for a company domain — things Clay and Tavily miss for
small companies. Gated by `apollo.apiKey`; if not configured, the research pass continues
without it.

**In scope:** `tools.xml` MCP client config; new `aria-tool-apollo-research` flow;
`ask-model-request.dwl` tool registration; `validate-tool-calls.dwl` allowed tools;
new `apollo-response.dwl` shaper; `pipeline-research.xml` calling Apollo in the deep
research pass.

**Out of scope:** Apollo contact export or bulk enrichment; writing contacts to Salesforce
(Phase 7 reporting AC); email sending to Apollo-sourced contacts.

**Assumptions — confirmed 2026-11-24:**
1. Apollo MCP server at `mcp.apollo.io` exposes a tool accepting a company domain, returning
   contacts, tech stack, and funding. Tool name and exact schema verified at build time.
2. `apollo.apiKey` follows the same pattern as `search.apiKey` and `clay.apiKey` — set in
   Runtime Manager, never logged.
3. Apollo free tier (600 req/day) is sufficient for ARIA's research volume.
4. Tech stack from Apollo replaces the weak Tavily tech search signal — both kept and merged,
   Apollo takes precedence.

---

### AC-122: Apollo MCP client config in tools.xml
- Seller case: None (infrastructure)
- Scenario: `tools.xml` is loaded by the Mule runtime
- Action: Runtime initialises all connectors
- Expected: An `mcp:client-config` named `ARIA_Apollo_MCP` is present in `tools.xml`, pointing at `mcp.apollo.io`, using Streamable HTTP transport, with `apollo.apiKey` as the Bearer auth token
- Must not: Expose `apollo.apiKey` in a log line; break the Tavily or Clay configs
- Verification: `mvn -B -ntp package` exits 0
- Priority: Required
- Status: approved

---

### AC-123: apollo_research tool registered and gated
- Seller case: Case 2 (Stockwise — eight new locations)
- Scenario: `ask-model-request.dwl` builds the tool list; `apollo.apiKey` is set
- Action: The tool list is assembled
- Expected: Tool named `apollo_research` appears with description: "Look up decision-makers, tech stack, and funding for a company by domain. Returns up to 3 contacts (name, title, LinkedIn), the tools they use, and their latest funding round." Tool is absent when `apollo.apiKey` is not set. `validate-tool-calls.dwl` accepts `apollo_research` with a domain input and rejects it if Apollo not configured.
- Must not: Add `apollo_research` to allowed tools when `apollo.apiKey` is empty
- Verification: DataWeave test on `ask-model-request.dwl` with `apolloEnabled=true` asserts tool present; with `apolloEnabled=false` asserts tool absent
- Priority: Required
- Status: approved

---

### AC-124: aria-tool-apollo-research flow returns contacts, tech stack, funding
- Seller case: Case 2 (Stockwise — eight new locations)
- Scenario: `aria-tool-apollo-research` is called with `vars.toolCall.query` set to a company domain
- Action: Flow calls `mcp:call-tool` on `ARIA_Apollo_MCP`
- Expected: Response shaped by `apollo-response.dwl` returns: `{contacts: [{name, title, linkedin_url}] (max 3), tech_stack: [String], funding: {round, amount_usd, date, investors: [String]}, domain: String}`. All fields nullable — if Apollo has no data, field is `null` not missing.
- Must not: Return raw Apollo MCP response to caller; log contact names or email addresses
- Verification: DataWeave test on `apollo-response.dwl` with fixtures for full data, partial data (no funding), and empty response
- Priority: Required
- Status: approved

---

### AC-125: Apollo enriches research_pack — backward compatible
- Seller case: Case 1 (Stockwise sync)
- Scenario: `pipeline-research.xml` runs a deep research pass with `apollo.apiKey` set
- Action: Apollo research called after ICP and signals; result merged into `pipeline-assemble-pack.dwl`
- Expected: `research_pack` gains two new optional keys: `contacts` (array, AC-124 shape) and `tech_stack` (array of strings, Apollo merged with Tavily tech signal). All existing top-level keys (`account`, `icp_result`, `signals_result`, `relationship`, `evidence_against`, `source_passages`, `tools_used`, `usage`) remain present and unchanged.
- Must not: Fail `pipeline-research.xml` if Apollo returns empty or errors — log WARN and continue with `contacts: []`, `tech_stack: []`
- Verification: `python3 tests/aria-dwtest.py` exits 0 with no changes to existing fixtures; new fixture asserts `contacts` and `tech_stack` present when Apollo data provided
- Priority: Required
- Status: approved

---

### AC-126: Graceful fallback when Apollo not configured or fails
- Seller case: None (resilience)
- Scenario: `apollo.apiKey` is not set, or `mcp:call-tool` returns an error
- Action: `pipeline-research.xml` or `ask.xml` attempts Apollo lookup
- Expected: Flow logs `WARN "ARIA apollo research unavailable, reason=..., correlation_id=..."` and continues; `research_pack.contacts` is `[]` and `research_pack.tech_stack` falls back to Tavily tech signal only; no error surfaced to rep
- Must not: Raise `ARIA:SEARCH_FAILED` or any error that aborts the research pass; change the HTTP response status code
- Verification: DataWeave test with `apolloEnabled=false` asserts research_pack complete with empty contacts and tech_stack from Tavily only
- Priority: Required
- Status: approved
