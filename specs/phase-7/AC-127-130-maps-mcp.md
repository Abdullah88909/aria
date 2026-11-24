# Phase 7 — Google Maps MCP integration (AC-127–130)

**Goal:** Add Google Maps as a new MCP tool that returns a company's verified location count.
For Stockwise's ICP, "opening 8 new locations" is the core buying trigger — right now ARIA
only catches this if it shows up in a news article. Google Maps gives us the ground truth
directly.

**In scope:** `tools.xml` MCP client config; new `aria-tool-location-research` flow;
`ask-model-request.dwl` tool registration; new `maps-response.dwl` shaper;
`pipeline-research.xml` calling it in the deep research pass; new `location_expansion`
signal type in signals detection.

**Out of scope:** Google Maps directions, routing, or geocoding; storing location addresses
in Salesforce; replacing the existing `location_mismatch` evidence-against check.

**Assumptions — confirmed 2026-11-24:**
1. Google Maps MCP server (hosted by Google) exposes a Places search tool accepting a company
   name and returning location count and addresses. Requires a billing account on free tier.
2. `maps.apiKey` property follows same pattern as other keys — Runtime Manager, never logged.
3. Strength thresholds: count ≥ 6 → strong, 3–5 → moderate, 1–2 → weak, no data →
   not_available. Adjust during build if needed — mark AC-129 [revised] with reason.

---

### AC-127: Google Maps MCP client config in tools.xml
- Seller case: None (infrastructure)
- Scenario: `tools.xml` is loaded by the Mule runtime
- Action: Runtime initialises all connectors
- Expected: An `mcp:client-config` named `ARIA_Maps_MCP` present in `tools.xml`, pointing at Google's Maps MCP endpoint, Streamable HTTP transport, `maps.apiKey` as auth token
- Must not: Expose `maps.apiKey` in a log line; break Tavily, Clay, or Apollo configs
- Verification: `mvn -B -ntp package` exits 0
- Priority: Required
- Status: approved

---

### AC-128: location_research tool registered and gated
- Seller case: Case 2 (Stockwise — eight new locations)
- Scenario: `ask-model-request.dwl` builds tool list; `maps.apiKey` is set
- Action: Tool list assembled
- Expected: Tool named `location_research` appears with description: "Look up how many physical locations a company has using Google Maps. Returns location count and a sample of addresses. Use this to verify office expansion or multi-site signals." Tool absent when `maps.apiKey` not set.
- Must not: Add `location_research` to allowed tools when `maps.apiKey` is empty
- Verification: DataWeave test on `ask-model-request.dwl` with `mapsEnabled=true/false` asserts presence/absence
- Priority: Required
- Status: approved

---

### AC-129: aria-tool-location-research returns location count and expansion signal
- Seller case: Case 2 (Stockwise — eight new locations)
- Scenario: `aria-tool-location-research` called with `vars.toolCall.query` set to a company name
- Action: Flow calls `mcp:call-tool` on `ARIA_Maps_MCP`
- Expected: Response shaped by `maps-response.dwl` returns: `{location_count: Number, signal: "location_expansion" | "single_location" | "unknown", strength: "strong" | "moderate" | "weak" | "not_available", sample_addresses: [String] (max 3), company: String}`. Strength rules: count ≥ 6 → strong, 3–5 → moderate, 1–2 → weak, no data → not_available.
- Must not: Return raw Maps MCP response; log full address list
- Verification: DataWeave test on `maps-response.dwl` with fixtures for 8 locations (strong), 4 locations (moderate), 1 location (weak), no data (not_available)
- Priority: Required
- Status: approved

---

### AC-130: Location signal merges into research_pack and falls back gracefully
- Seller case: Case 2 (Stockwise — eight new locations)
- Scenario: `pipeline-research.xml` deep research pass; `maps.apiKey` set or not set
- Action: Location research called after signals pass; result merged into `pipeline-assemble-pack.dwl`
- Expected: When Maps configured: `research_pack.signals_result.signals` gains a `location_expansion` entry in the same shape as existing signals (`{signal, strength, evidence, source_url}`). When Maps not configured or fails: log `WARN "ARIA location research unavailable, reason=..., correlation_id=..."`, continue with no `location_expansion` signal added — existing signals unchanged.
- Must not: Fail the research pass or change existing signal entries; add `location_expansion` twice if Maps and Tavily both detect it — Maps result takes precedence
- Verification: DataWeave test on `pipeline-assemble-pack.dwl` with Maps fixture asserts `location_expansion` signal present; without Maps asserts existing signals unchanged and no location signal added
- Priority: Required
- Status: approved
