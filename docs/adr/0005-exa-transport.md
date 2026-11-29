# ADR-0005: Exa as web-search provider via direct REST

**Date:** 2026-11-26
**Status:** Accepted
**Supersedes:** AC-118–121 (Phase 7 Tavily MCP migration, `specs/phase-7/AC-118-121-tavily-mcp.md`)

## Context

ARIA's web-search tool calls an external search API to gather buying signals and answer rep questions.
Phase 7 specified migrating from Tavily direct REST to Tavily via MCP connector (AC-118–121).
That spec was written but the implementation kept direct REST (`3435fb8`), leaving a spec/code mismatch.

Phase 7b replaces Tavily with Exa and must settle the transport question.

## Decision

Use **Exa via direct REST** (`api.exa.ai`, HTTPS, `x-api-key` header).

Rationale:
1. No Anypoint Exchange-listed Exa MCP server exists; building a custom one adds complexity with no benefit.
2. The existing direct REST pattern (Clay, Apollo, Anthropic, Gmail) is already established and tested.
3. Exa's `highlights` field returns pre-extracted sentences — better signal quality than Tavily's raw `content` snippets.
4. The internal `{title, url, snippet, published_date}` shape is unchanged; `signals-detect.dwl` and the verifier need no edits.

## Consequences

- `search.apiKey` property now holds an Exa key (Abdullah sets it in Mule Runtime Manager).
- `web-search-request.dwl` sends `{query, numResults, type:"neural", useAutoprompt:true, contents:{highlights:{...}}}`.
- `web-search-response.dwl` maps `r.highlights[0]` → `snippet`, `r.publishedDate` → `published_date`.
- If Exa later publishes an Anypoint MCP connector, revisit; the internal shape contract makes the swap trivial.
