---
phase: 2
area: disqualifiers-triggers
status: approved
approved_by: Abdullah
approved_date: 2026-11-20
---

# Disqualifiers and trigger hypotheses (Phase 2, Item 5)

**Goal:** A seller config (keyword lists) and a new check file (`signal-disqualifier-check.dwl`)
that produces `disqualifier_hit` items automatically from signal passage text, so rule 2 fires
from real data rather than a hand-set fixture flag. Trigger hypotheses explain *why* a matched
signal matters for this specific seller.

**In scope**
- `config/sellers/stockwise.yml` — disqualifier keywords and trigger hypothesis pairs for the Stockwise seller
- `aria-mule/src/main/resources/dw/signal-disqualifier-check.dwl` — passage-level keyword scan; outputs `{evidence_against: [...], matched_triggers: [...]}`
- DataWeave tests added to `tests/aria-dwtest.py`
- New anchor fixture `evals/fixtures/phase-2/clearfield-tools.yml` (Stockwise case 6, disqualifier skip)

**Out of scope**
- Competitor-product detection ("incumbent contract" from named competitor — needs an entity list, Phase 6)
- Lowering timing from hot to warm via evidence-against (needs ADR first — fourth Phase 2 behaviour)
- Changes to `signal-event-check.dwl`, `decision-readings.dwl`, `decision-action.dwl`, or `decision-flip.dwl`
- Wiring into Mule flows

**Assumptions confirmed**
1. **Disqualifier keywords for Stockwise:** `["layoffs", "lay off", "laying off", "hiring freeze", "restructuring", "bankruptcy", "chapter 11"]`
2. **Config format:** YAML file per seller under `config/sellers/`; tests pass it via `vars.seller`
3. **Trigger hypotheses shape:** `[{signal: "news_mentions", hypothesis: "..."}, ...]`; matching adds `matched_triggers` to output — does not change the action
4. **Sixth anchor account:** Clearfield Tools — fit strong, timing hot, coverage sufficient, no CRM relationship; layoffs signal in passage → `disqualifier_hit` → `skip`

---

### AC-022: Seller config defines disqualifier keywords and trigger hypotheses
- Seller case: none (structural)
- Scenario: `config/sellers/stockwise.yml` does not yet exist
- Action: file is created with a `disqualifiers` keyword list and a `triggers` list of `{signal, hypothesis}` pairs
- Expected: the YAML is valid; `disqualifiers` is a non-empty list of lowercase strings; `triggers` contains at least one entry for `news_mentions` and one for `hiring_surge`; a DataWeave script can load it as `vars.seller` and read both fields
- Must not: contain account-specific data; be the only place keywords are tested
- Verification: `signal check: seller config loads` — test reads the file, asserts `disqualifiers` is non-empty and `triggers` has at least two entries
- Priority: Required
- Status: approved

---

### AC-023: Disqualifier keyword check produces `disqualifier_hit` from passage
- Seller case: Stockwise case 6 (Clearfield Tools — layoffs in passage)
- Scenario: a detected signal whose passage contains a word from `seller.disqualifiers` (e.g. "layoffs")
- Action: `signal-disqualifier-check.dwl` is called with that signal and `vars.seller`
- Expected: `evidence_against` contains `{"type": "disqualifier_hit", signal: <signal_name>, detail: "disqualifier keyword: layoffs"}`; a passage with none of the keywords produces no `disqualifier_hit` item
- Must not: flag a keyword that appears only in a URL or in HTML boilerplate (passage is already normalized title+snippet)
- Verification: two tests — `signal check: disqualifier keyword detected` and `signal check: no disqualifier keyword`
- Priority: Required
- Status: approved

---

### AC-024: Disqualifier routes account to Skip via full pipeline
- Seller case: Stockwise case 6 (Clearfield Tools)
- Scenario: Clearfield Tools fixture — fit strong, timing hot, coverage sufficient, no CRM relationship; one detected signal whose passage contains "layoffs"
- Action: `signal-disqualifier-check.dwl` → `decision-readings.dwl` → `decision-action.dwl` (full pipeline in test)
- Expected: action is `skip`; reason names the disqualifier keyword; no manual `evidenceAgainst` fixture field is needed
- Must not: produce `contact` when `disqualifier_hit` is in `evidence_against` (rule 2 fires before rule 4)
- Verification: test named `signal check: Clearfield Tools disqualifier skip`
- Priority: Required
- Status: approved

---

### AC-025: Trigger hypothesis match annotates matched signal
- Seller case: Stockwise case 1 (Harbor & Pine — new locations is the core trigger)
- Scenario: a detected `news_mentions` signal whose evidence contains "new locations" (matches the `news_mentions` trigger for Stockwise)
- Action: `signal-disqualifier-check.dwl` is called; it checks the signal type against `seller.triggers`
- Expected: when the signal type matches a trigger entry, `matched_triggers` in the output includes `{signal: "news_mentions", hypothesis: "new locations → inventory spread across sites"}`; routing is unchanged
- Must not: change the action or any `evidence_against` item when a trigger matches; annotate non-matching signals as disqualifiers
- Verification: test named `signal check: trigger hypothesis matched`
- Priority: Could
- Status: approved
