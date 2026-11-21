---
phase: 2
area: entity-event-checks
status: approved
approved_by: Abdullah
approved_date: 2026-11-20
---

# Entity and event checks (Phase 2, Item 4)

**Goal:** A new DataWeave file (`signal-event-check.dwl`) that inspects each signal's
title and snippet after detection and produces `evidence_against` items automatically —
no manual fixture flags. The five anchor accounts produce the right actions from signal
data, not from hand-set fields.

**In scope**
- `aria-mule/src/main/resources/dw/signal-event-check.dwl` — takes the signals result
  (after `signals-ai-merge.dwl`) and account context (domain, Clay name, country);
  outputs `evidence_against` array
- Entity name check: domain root or Clay name must appear in signal title+snippet
- Franchise keyword check: franchise-indicating words in passage → `franchise_authority`
- Location mismatch check: passage names a conflicting home country → `entity_ambiguity`
- Stale publication check: `age_days > 180` OR repost keywords → `stale_signal`;
  undated news/funding/event signals cannot make timing hot;
  own-site hiring pages (`pageKind: "own site"`) subject to same 180-day threshold;
  job-board hiring listings (`pageKind: "job posting"`) exempt (live by nature)
- Syndication dedup: near-identical titles count as one event
- DataWeave test cases added to `tests/aria-dwtest.py`
- Updated fixtures in `evals/fixtures/phase-2/` — remove manually-set `evidenceAgainst`
  fields for Harbor & Pine and Ridgeline (now produced automatically by the check)

**Out of scope**
- Parsing event dates from free-text passages (requires AI — Phase 6)
- Cross-referencing entity locations against a knowledge base
- Changes to `signals-detect.dwl`, `signals-ai-verify.dwl`, or any existing signals file
- Wiring into `signals.xml` or `discover.xml` (integration is a later step)
- Counterevidence lowering timing (needs ADR first)

**Assumptions confirmed**
1. **Stale threshold:** `age_days > 180` → stale for news, funding, event signals and
   own-site hiring pages. Job-board hiring listings (`pageKind: "job posting"`) are
   exempt — live by nature.
2. **Repost keywords:** `["originally published", "first reported", "re-released",
   "republished", "as of 20"]` (last catches "as of 2022", "as of 2023" etc.).
3. **Franchise keywords:** `["franchise", "franchisee", "franchise agreement",
   "franchise operator", "franchise location", "franchised"]`.
4. **Entity name check:** normalized title+snippet (lowercase, collapsed whitespace)
   must contain the domain root (first segment before `.` or `-`, minimum 4 chars) OR
   the first word of the Clay name (minimum 4 chars). If neither found → `entity_ambiguity`.
5. **Location check scope:** fires only when Clay `country` is known AND the passage
   contains a demonym or country name from a fixed list that conflicts with the account's
   country, without also mentioning the account's country. Does NOT fire for expansion
   articles where both countries are mentioned.
6. **Syndication threshold:** > 70% word overlap in normalized titles (stop words
   stripped) → syndicated copy.
7. **Input shape:** `signal-event-check.dwl` reads
   `payload = {signals: [...], summary: {...}}` (full output of `signals-ai-merge.dwl`)
   and `vars.account = {domain, name, country}`.
   Output: `{evidence_against: [...]}`.

---

### AC-015: Entity name check flags a signal with no account name in the passage
- Seller case: Stockwise case 3 (Greenway Retail — name matches two entities)
- Scenario: a signal result whose title+snippet contains no reference to the account
  domain root or Clay name
- Action: `signal-event-check.dwl` is called with that signal and the account context
- Expected: `evidence_against` contains one item
  `{type: "entity_ambiguity", signal: <signal_name>, detail: <string naming the check>}`;
  a signal whose title+snippet DOES contain the domain root produces no `entity_ambiguity`
  item
- Must not: flag a signal that contains the domain root, even if the Clay name is absent
- Verification: two test cases in `aria-dwtest.py` named
  `signal check: entity name mismatch` and `signal check: entity name match`
- Priority: Required
- Status: approved

---

### AC-016: Franchise keyword check flags buying authority as unclear
- Seller case: Stockwise case 1 (Harbor & Pine — new locations are franchisee-owned)
- Scenario: a signal result whose title+snippet contains a franchise-indicating keyword
  (Assumption 3)
- Action: `signal-event-check.dwl` is called
- Expected: `evidence_against` contains
  `{type: "franchise_authority", signal: <signal_name>, detail: <string quoting the
  matched keyword>}`;
  a passage with no franchise keywords produces no `franchise_authority` item
- Must not: flag "franchise" appearing in a URL path or in the account name itself
- Verification: two test cases named `signal check: franchise keyword detected` and
  `signal check: no franchise keyword`
- Priority: Required
- Status: approved

---

### AC-017: Location mismatch check flags a conflicting home country
- Seller case: Stockwise case 3 (Greenway Retail — UK holding company surfacing
  alongside US chain)
- Scenario: account Clay country is "United States"; signal passage contains
  "United Kingdom" or "British" with no mention of the account's home country
  (Assumption 5)
- Action: `signal-event-check.dwl` is called
- Expected: `evidence_against` contains
  `{type: "entity_ambiguity", signal: <signal_name>,
  detail: "location mismatch: passage suggests <country>"}`;
  a passage that mentions a foreign country only in an expansion context (passage also
  contains the account's home country) produces no item
- Must not: fire when Clay country is null or unknown
- Verification: three test cases named `signal check: location mismatch`,
  `signal check: expansion mention no flag`, `signal check: unknown country no flag`
- Priority: Required
- Status: approved

---

### AC-018: Stale publication check — news/funding/event and own-site hiring pages
- Seller case: Stockwise case 2 (Ridgeline Outdoor — 2-year-old repost)
- Scenario: a signal result that is stale by one of four conditions:
  (a) news/funding/event signal with `age_days > 180`;
  (b) hiring signal from the company's own careers page (`pageKind: "own site"`)
      with `age_days > 180`;
  (c) any signal whose passage contains a repost keyword (Assumption 2);
  (d) any news/funding/event signal that is undated (`age_days` null)
- Action: `signal-event-check.dwl` is called; `evidence_against` output passed to
  `decision-readings.dwl`
- Expected:
  - Condition (a/b/c/d) → `evidence_against` contains
    `{type: "stale_signal", signal: <signal_name>, detail: <reason string>}`
  - When all detected signals are stale, timing is at most `"none"` (never `"hot"` or
    `"warm"`)
  - A job-board hiring result (`pageKind: "job posting"`) with `age_days > 730` → no
    stale flag (live by nature)
  - An undated hiring result with `pageKind: "job posting"` → no stale flag
- Must not: flag a fresh signal (`age_days <= 180`, no repost keyword) as stale; flag a
  job-board posting on age alone
- Verification: five test cases: `signal check: stale age news`,
  `signal check: stale own-site hiring`, `signal check: repost keyword`,
  `signal check: undated news signal`, `signal check: job-board hiring no stale flag`
- Priority: Required
- Status: approved

---

### AC-019: Syndicated copies of the same event count as one
- Seller case: none (structural)
- Scenario: two signal results from different sources whose normalized titles share
  > 70% word overlap (Assumption 6)
- Action: `signal-event-check.dwl` is called with both results
- Expected: the output marks the duplicate as
  `{type: "syndicated_copy", signal: <signal_name>, detail: "duplicate of <first_url>"}`;
  the signal strength is computed from the deduplicated set only
- Must not: deduplicate results with ≤ 70% title word overlap; deduplicate results from
  the same URL (already handled upstream)
- Verification: two test cases named `signal check: syndicated copies deduped` and
  `signal check: distinct titles kept`
- Priority: Should
- Status: approved

---

### AC-020: Harbor & Pine automatically routes to Research via franchise detection
- Seller case: Stockwise case 1
- Scenario: Harbor & Pine fixture updated — manual `evidenceAgainst` removed; signal
  passage contains "franchisee-owned locations"; `signal-event-check.dwl` runs before
  `decision-action.dwl`
- Action: full pipeline: `signal-event-check.dwl` → `decision-readings.dwl` →
  `decision-action.dwl`
- Expected: action is `research`; reason names franchise authority; no manual
  `evidenceAgainst` fixture field is needed
- Must not: produce `contact` when `franchise_authority` is in `evidence_against`
  (rule 3 fires before rule 4)
- Verification: test case named `signal check: Harbor & Pine auto-research` exits 0
- Priority: Required
- Status: approved

---

### AC-021: Ridgeline Outdoor automatically routes to Watch via stale detection
- Seller case: Stockwise case 2
- Scenario: Ridgeline fixture updated — manual `evidenceAgainst` removed; signal has
  `age_days: 730`; `signal-event-check.dwl` runs before `decision-action.dwl`
- Action: full pipeline: `signal-event-check.dwl` → `decision-readings.dwl` →
  `decision-action.dwl`
- Expected: action is `watch`; reason names stale signal; no manual `evidenceAgainst`
  fixture field is needed
- Must not: produce `contact` or `hot` timing when all detected signals are stale
- Verification: test case named `signal check: Ridgeline auto-watch` exits 0
- Priority: Required
- Status: approved
