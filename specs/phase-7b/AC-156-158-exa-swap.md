## Goal

Replace Tavily with Exa as ARIA's web-search provider. Pure provider swap — the internal `{title, url, snippet, published_date}` shape consumed by `signals-detect.dwl` and the verifier is unchanged.

**In scope**
- `tools.xml` HTTP config and auth header
- `web-search-request.dwl` body for Exa's `/search` API
- `web-search-response.dwl` field mapping from Exa response
- `aria-dwtest.py` fixtures and check labels
- ADR `docs/adr/0005-exa-transport.md`; supersede `specs/phase-7/AC-118-121-tavily-mcp.md`; update `specs/current/signals.md`

**Out of scope**
- `signals-detect.dwl`, `pipeline-verification.dwl` — read the already-mapped internal shape; no changes needed

---

### AC-156: Exa HTTP config replaces Tavily in tools.xml
- Seller case: none
- Scenario: `aria-tool-web-search` currently points to `api.tavily.com` with `Authorization: Bearer`
- Action: deploy updated `tools.xml`
- Expected: `ARIA_Tavily_API` replaced by `ARIA_Exa_API` pointing to `api.exa.ai:443`; header `x-api-key: ${search.apiKey}`; existing `search.apiKey` property reused
- Must not: leave any `api.tavily.com` reference; log `search.apiKey`
- Verification: `mvn package -DskipTests` exits 0; grep confirms no `api.tavily.com` in `tools.xml`
- Priority: Required
- Status: approved

### AC-157: Exa request body produced by web-search-request.dwl
- Seller case: Stockwise case 1
- Scenario: `vars.toolCall.query = "Harbor Pine outdoor expansion news"`, no date filter
- Action: `web-search-request.dwl` runs
- Expected: `{query, numResults:5, type:"neural", useAutoprompt:true, contents:{highlights:{numSentences:2,highlightsPerUrl:1}}}`; with `searchSpec.start_date` → adds `startPublishedDate`; no Tavily fields
- Must not: include `search_depth`, `include_answer`, `include_raw_content`, `include_images`
- Verification: `aria-dwtest.py` fixture matches shape exactly
- Priority: Required
- Status: approved

### AC-158: Exa response mapped to ARIA internal shape
- Seller case: Stockwise case 1
- Scenario: Exa returns `{results: [{title, url, publishedDate, highlights:["sentence..."]}]}`
- Action: `web-search-response.dwl` processes response
- Expected: `{title, url, snippet}` where `snippet = highlights[0]` truncated to 500 chars; `published_date` only when `publishedDate` present; null highlights → `snippet:""`; non-objects dropped; max 5 results; raw text and garbage handled
- Must not: expose `highlights` or `publishedDate` to callers
- Verification: `aria-dwtest.py` Exa fixture — 3 objects returned, correct fields, snippet ≤ 500; raw text → same count; garbage → `[]`
- Priority: Required
- Status: approved
