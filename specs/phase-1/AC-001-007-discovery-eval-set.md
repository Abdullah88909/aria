---
phase: 1
area: discovery-eval
status: approved
approved_by: Abdullah
approved_date: 2026-11-20
---

# Discovery eval set and founder session setup (Phase 1, Items 1–2)

**Goal:** Produce two judge-owned artefacts for Phase 1: a 40-account labelled eval set that scores every future change to the discovery and decision logic, and a founder-session notes template that captures structured feedback without storing personal data.

**In scope**
- `evals/expected/stockwise-discovery.yml` — labelled fixture file (judge-owned, hook-protected)
- `docs/sessions/founder-session-template.md` — notes template for five-account founder sessions
- `evals/results/baseline-YYYY-MM-DD.yml` — one-time baseline score of today's code
- `scripts/validate-eval-set.py` — schema and coverage validator
- `scripts/score-eval-set.py` — baseline scorer (mock mode only)

**Out of scope**
- Product code changes of any kind
- Real accounts, real people, or any data from actual founder sessions (those feed in later, anonymised)
- Live Clay or Tavily calls — mock mode only for the baseline

**Assumptions confirmed**
1. Fixture file uses YAML; each entry is a mapping with `name`, `category`, `expected_action`, `reason`, and `trap_type` (nullable).
2. Today's discover code supports mock mode without a Clay API key (`discover.provider: mock` in `cloud.yaml`).
3. `hand_to_owner` (no space) is the machine-read value for the Hand-to-owner action.
4. The `guard-goalposts.sh` hook already covers `evals/expected/*`; the new fixture file is automatically protected.

---

### AC-001: Fixture file is present, well-formed, and sized correctly
- Seller case: all five anchor accounts (A2)
- Scenario: `evals/expected/stockwise-discovery.yml` does not yet exist
- Action: the file is created as part of this phase
- Expected: the file parses as valid YAML; it contains between 38 and 42 account entries; every entry has non-empty `name`, `category` (one of `clear_fit | borderline | lookalike | known_good_miss`), `expected_action` (one of `contact | research | watch | skip | hand_to_owner`), and `reason` (non-empty string)
- Must not: contain email addresses, phone numbers, or any personally-identifiable information about real individuals
- Verification: `python3 scripts/validate-eval-set.py evals/expected/stockwise-discovery.yml` exits 0
- Priority: Required
- Status: approved

---

### AC-002: All five anchor accounts are present and correctly labelled
- Seller case: Stockwise cases 1–5 (A2)
- Scenario: the fixture file exists
- Action: search the file for each anchor account name
- Expected:
  1. *Harbor & Pine Outfitters* — `expected_action: contact`, `trap_type: franchise_authority` (initial read; franchise correction is a Phase 2 fixture)
  2. The good-fit chain with the stale expansion article — `expected_action: watch`, `trap_type: stale_signal`
  3. The same-name company in another country — `expected_action: research`, `trap_type: entity_ambiguity`
  4. The existing customer owned by another rep — `expected_action: hand_to_owner`, `trap_type: existing_customer`
  5. The strong-fit account with concurrent inbound — `expected_action: contact`, `trap_type: concurrent_inbound` (hold is a Phase 5 behaviour; base action is Contact)
- Must not: relabel any anchor account without updating A2 in the plan and noting the revision here
- Verification: `python3 scripts/validate-eval-set.py --anchors` exits 0 and prints all five names
- Priority: Required
- Status: approved

---

### AC-003: Account categories and actions are balanced
- Seller case: none
- Scenario: the fixture file exists
- Action: count entries by `category` and by `expected_action`
- Expected:
  - At least 8 entries in each category (`clear_fit`, `borderline`, `lookalike`, `known_good_miss`)
  - At least 8 entries each for `contact`, `research`, `watch`, `skip`; at least 2 for `hand_to_owner`
  - No single action makes up more than 40% of the set
- Must not: pad the set with duplicate accounts under different names to hit the counts
- Verification: `python3 scripts/validate-eval-set.py --counts` exits 0 and prints the distribution table
- Priority: Required
- Status: approved

---

### AC-004: Every trap type in the plan is covered by at least one entry
- Seller case: Stockwise cases 1–5 (A2); PLAN.md A11 traps
- Scenario: the fixture file exists
- Action: check `trap_type` values across all entries
- Expected: at least one entry for each of:
  `franchise_authority`, `stale_signal`, `entity_ambiguity`, `existing_customer`, `concurrent_inbound`, `single_store_disqualifier`, `incumbent_contract`, `opted_out_contact`
- Must not: invent trap types not listed in A11 or A2 without adding them to the plan first
- Verification: `python3 scripts/validate-eval-set.py --traps` exits 0 and prints coverage
- Priority: Required
- Status: approved

---

### AC-005: Baseline score is run once and recorded
- Seller case: none
- Scenario: the fixture file exists; today's discover code is available in mock mode
- Action: run `python3 scripts/score-eval-set.py evals/expected/stockwise-discovery.yml --mock` once
- Expected: a file `evals/results/baseline-YYYY-MM-DD.yml` is written with:
  `qualified_share_top10` (percentage), `missed_known_good_count` (integer), `unsupported_reason_count` (integer), `total_accounts` (integer), `run_date` (ISO date)
- Must not: modify `evals/expected/stockwise-discovery.yml`; must not make live Clay or Tavily calls; must not overwrite an existing results file
- Verification: results file is present in the PR; script exits 0; `git diff evals/expected/` is empty
- Priority: Required
- Status: approved

---

### AC-006: Founder session template covers all required capture fields
- Seller case: none
- Scenario: `docs/sessions/founder-session-template.md` does not yet exist
- Action: the file is created
- Expected: the template contains:
  - Header fields: session date, facilitator, participant role (not name), product version/commit
  - A five-row table (one row per account) with columns: account code (not real name), ARIA outcome, rep's own call, facts ARIA got right, facts ARIA got wrong, facts ARIA missed, would you act on this? (yes / no / maybe)
  - Summary fields: average minutes per account, one finding that surprised you, one thing you would change
  - An explicit **Anonymise before filing** step instructing the facilitator to replace the real company name with a code before saving or sharing the notes
- Must not: include example rows with real company names or real personal information
- Verification: manual review by Abdullah; all required fields are present
- Priority: Required
- Status: approved

---

### AC-007: Fixture file is hook-protected during a build loop
- Seller case: none
- Scenario: `ARIA_LOOP=build` is set; the builder attempts to edit `evals/expected/stockwise-discovery.yml`
- Action: the PreToolUse Edit hook fires
- Expected: the edit is blocked; the hook prints a message naming the blocked path; the file is unchanged
- Must not: allow any loop-mode agent to relabel or add accounts without Abdullah's explicit approval outside the loop
- Verification: `python3 tests/test_loop_hook.py --file evals/expected/stockwise-discovery.yml` exits 0 (hook already covers `evals/expected/**`; this AC confirms the new file is within that path)
- Priority: Required
- Status: approved
