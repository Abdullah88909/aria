# Phase 7 — Deep research as default (AC-113–117)

**Goal:** Every account lookup runs a richer two-phase research pass. Phase 1 runs 6 Tavily
searches in parallel (adds career page and leadership change to the existing 4). Phase 2 runs
Apollo.io, Google Maps, and 0–3 targeted follow-up searches in parallel, keyed to what Phase 1
found. No flag, no button — this is the floor for every recommendation.

**In scope:** `signals-specs.dwl` (6 searches); `signals.xml` scatter-gather (Phase 1);
new `signals-followup-specs.dwl` (follow-up query builder); `pipeline-research.xml` (Phase 2
orchestration calling Apollo + Maps + follow-ups); `pipeline-assemble-pack.dwl` (richer
source pack); timeout budgets.

**Out of scope:** Crunchbase (no free tier); BuiltWith (too expensive); AI-generated
follow-up queries (follow-ups are deterministic rules only); changes to `pipeline-analysis.dwl`,
`pipeline-verification.dwl`, or `pipeline-draft.dwl`.

**Assumptions — confirmed 2026-11-24:**
1. Career page search uses a site-scoped Tavily query (`site:<domain> careers OR jobs OR
   "open roles"`), not a direct HTTP fetch.
2. Leadership change search query: `"<company> new VP OR Director OR Head hired appoints joins"`,
   no date filter.
3. Follow-up rules are deterministic: `funding` fired → 1 follow-up; `hiring_surge` fired →
   1 follow-up; `news_mentions` fired → 1 follow-up. Max 3 total.
4. Phase 1 timeout: 25s (up from 20s to accommodate 2 extra searches).
   Phase 2 timeout: 25s (Apollo + Maps + follow-ups all in parallel).
   Total budget: 50s.
5. If Phase 2 times out, research pack is returned with Phase 1 results only — no error.
6. `source_passages` enrichment applies to new deep search results only; existing
   `vars.sources` URLs keep their current shape for backward compatibility.

---

### AC-113: Phase 1 — 6 parallel Tavily searches
- Seller case: Case 2 (Stockwise — eight new locations)
- Scenario: `aria-signals-for-account` is called for any account domain
- Action: The scatter-gather executes
- Expected: 6 routes run in parallel within a 25s hard stop:
  1. news — existing query unchanged
  2. funding — existing query unchanged
  3. hiring — existing query unchanged
  4. tech — existing query unchanged
  5. careers — `"site:<domain> careers OR jobs OR \"open roles\""`, no date filter, result captured as `signalSearches.careers`
  6. leadership — `"<company> new VP OR Director OR Head hired appoints joins"`, no date filter, result captured as `signalSearches.leadership`
  All 6 results captured in `vars.signalSearches`; a timed-out or failed route produces `{ok: false, reason: "timeout"}` for that key — the other routes are unaffected.
- Must not: Add latency beyond the 25s scatter-gather hard stop; run careers or leadership as separate sequential calls
- Verification: `python3 tests/aria-dwtest.py` — new fixtures assert `signalSearches.careers` and `signalSearches.leadership` present; existing 4-signal tests unchanged
- Priority: Required
- Status: approved

---

### AC-114: Phase 2 — Apollo, Maps, and follow-up searches run in parallel
- Seller case: Case 2 (Stockwise — eight new locations)
- Scenario: Phase 1 completes; `pipeline-research.xml` starts Phase 2
- Action: Apollo research, Google Maps location lookup, and 0–3 follow-up Tavily searches all launch in a single scatter-gather with a 25s budget
- Expected:
  - Apollo called via `aria-tool-apollo-research` (AC-124); result in `vars.apolloResult`
  - Maps called via `aria-tool-location-research` (AC-129); result in `vars.mapsResult`
  - `signals-followup-specs.dwl` builds 0–3 follow-up queries from Phase 1 signal results:
    `funding` fired → `"<company> funding use of funds expansion plans"`;
    `hiring_surge` fired → `"<company> VP Sales Director Operations hiring"`;
    `news_mentions` fired → query using top news event keyword.
    Follow-up results captured as `vars.signalFollowupSearches` (array, length 0–3)
  - All three groups complete (or timeout) within 25s before `pipeline-assemble-pack.dwl` runs
- Must not: Run follow-up searches when no qualifying signals fired; block pipeline if any Phase 2 call times out
- Verification: DataWeave test on `signals-followup-specs.dwl` with fixtures for 0, 1, 2, and 3 qualifying signals; assert query shapes correct and no follow-up built for undetected signals
- Priority: Required
- Status: approved

---

### AC-115: Source passages carry full metadata
- Seller case: None (infrastructure)
- Scenario: `pipeline-assemble-pack.dwl` runs after a full deep research pass
- Action: `source_passages` assembled from Phase 1 + Phase 2 results
- Expected: Each entry in `source_passages` has: `url` (String), `title` (String or null),
  `snippet` (String ≤ 400 chars or null), `fetch_date` (ISO-8601 date String),
  `signal_type` (one of: `news`, `funding`, `hiring`, `tech`, `careers`, `leadership`,
  `followup_funding`, `followup_hiring`, `followup_news`, `apollo`, `maps`)
- Must not: Break existing callers that only read `source_passages[N].url`; existing fields kept, new fields are additions
- Verification: DataWeave test on `pipeline-assemble-pack.dwl` with deep-research fixture; assert all 11 signal_type values accepted and `snippet` truncated at 400 chars
- Priority: Required
- Status: approved

---

### AC-116: Backward compatibility — research_pack shape unchanged
- Seller case: Case 1 (Stockwise sync)
- Scenario: `pipeline-analysis.dwl`, `pipeline-verification.dwl`, and `pipeline-draft.dwl` receive a research_pack from the new deep research path
- Action: Each downstream script reads its expected keys
- Expected: `research_pack` top-level keys (`account`, `icp_result`, `signals_result`,
  `relationship`, `evidence_against`, `source_passages`, `tools_used`, `usage`) all present
  with the same types as today. New keys (`contacts`, `tech_stack`) are additions only.
  All existing DataWeave tests in `tests/aria-dwtest.py` pass with exit 0 and no fixture changes.
- Must not: Add a required top-level key that downstream scripts would fail on if missing
- Verification: `python3 tests/aria-dwtest.py` exit 0 with no changes to existing fixtures
- Priority: Required
- Status: approved

---

### AC-117: Partial results on timeout; total budget 50s
- Seller case: None (resilience)
- Scenario: Phase 2 scatter-gather (Apollo + Maps + follow-ups) exceeds its 25s budget
- Action: The scatter-gather times out
- Expected: `pipeline-research.xml` catches the timeout, logs
  `WARN "ARIA deep research phase2 timeout, correlation_id=..."`, and continues to
  `pipeline-assemble-pack.dwl` with whatever Phase 2 results completed.
  Timed-out calls produce their respective empty defaults:
  `vars.apolloResult = {}`, `vars.mapsResult = {}`, `vars.signalFollowupSearches = []`.
  The returned `research_pack` is complete and valid with Phase 1 results at minimum.
- Must not: Return an error response; set `vars.step` to a failed state; surface the timeout to the rep
- Verification: MUnit or DataWeave test injecting a Phase 2 timeout asserts the assembled `research_pack` is valid and contains Phase 1 results with Apollo/Maps/follow-up fields at their empty defaults
- Priority: Required
- Status: approved
