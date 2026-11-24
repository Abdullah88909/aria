# Phase 7 — Eval comparison runs (AC-131–135)

**Goal:** Close the Phase 6 exit criterion. Run all 3 configs against the 40-case fixture,
generate the comparison table, record it, and add `rules+ai` to CI so accuracy regressions
on the AI path are caught automatically. The comparison resolves ADR-0003 (separate verifier
vs one workflow) with evidence, not preference.

**In scope:** Running `rules+ai` and `rules+ai+verifier` once each; `--compare` output;
nightly CI `rules+ai` weekly job; ADR-0003 verdict.

**Out of scope:** Expanding the fixture beyond 40 cases; changing scoring logic; running
`rules+ai+verifier` nightly (too expensive).

**Assumptions — confirmed 2026-11-24:**
1. `ARIA_AI_API_KEY` (Anthropic key) and `ARIA_MULE_HOST` (CloudHub app URL) are in GitHub
   Actions secrets — required for `rules+ai` in CI.
2. `rules+ai` CI job runs weekly at 03:00 UTC Sunday to cap spend.
3. ADR-0003 verdict criteria: verifier earns its place if `unsupported_claim_rate` drops
   by ≥ 0.05 AND `false_contact_rate` does not rise vs `rules+ai` alone, at ≤ 2× the cost.

---

### AC-131: rules+ai run completes against 40-case fixture
- Seller case: All 5 (Stockwise full set)
- Scenario: Mule running on CloudHub with live Claude API key; `evals/expected/stockwise-discovery.yml` has 40 accounts
- Action: `python3 scripts/score-eval-set.py --config rules+ai evals/expected/stockwise-discovery.yml`
- Expected: Script exits 0 or 2 (regression — recorded, not a build failure); result file written to `evals/results/<date>-rules-plus-ai.yml` with `config: "rules+ai"`, `total_accounts: 40`, `action_accuracy`, `false_contact_rate`, `cost_usd`, `mean_latency_ms`, `unsupported_claim_rate: null`
- Must not: Exit 1 (hard error); leave `evals/results/` without a rules+ai file; write fewer than 40 rows
- Verification: `ls evals/results/*rules-plus-ai*` returns at least one file; `python3 -c "import yaml; d=yaml.safe_load(open('evals/results/<file>')); assert d['total_accounts']==40"` passes
- Priority: Required
- Status: approved

---

### AC-132: rules+ai+verifier run completes against 40-case fixture
- Seller case: All 5 (Stockwise full set)
- Scenario: Same as AC-131; Mule pipeline includes `pipeline-verification.dwl` returning `claim_verdicts`
- Action: `python3 scripts/score-eval-set.py --config rules+ai+verifier evals/expected/stockwise-discovery.yml`
- Expected: Script exits 0 or 2; result file written to `evals/results/<date>-rules-plus-ai-plus-verifier.yml` with `config: "rules+ai+verifier"`, `total_accounts: 40`, `unsupported_claim_rate` as a non-null float between 0.0 and 1.0
- Must not: Exit 1; write `unsupported_claim_rate: null`
- Verification: `ls evals/results/*verifier*` returns at least one file; `unsupported_claim_rate` field is a float in the YAML
- Priority: Required
- Status: approved

---

### AC-133: --compare covers all 3 configs; recorded in learning log
- Seller case: None (measurement)
- Scenario: `evals/results/` contains at least one file each for `rules`, `rules+ai`, `rules+ai+verifier`
- Action: `python3 scripts/score-eval-set.py --compare`
- Expected: Output table shows exactly 3 rows (one per config) with all 5 columns: `false_contact_rate`, `missed_known_good`, `unsupported_claim_rate`, `cost_usd`, `mean_latency_ms`. Table recorded verbatim in `docs/learning/<date>-phase-7-eval-comparison.md`.
- Must not: Show fewer than 3 config rows; leave `unsupported_claim_rate` blank for `rules+ai+verifier`
- Verification: `python3 scripts/score-eval-set.py --compare` exits 0 and prints a 3-row table; learning log file exists with the table
- Priority: Required
- Status: approved

---

### AC-134: rules+ai added to CI as a weekly scheduled job
- Seller case: None (CI)
- Scenario: `nightly-eval.yml` currently runs `--config rules` nightly; `rules+ai` requires CloudHub Mule + API credits
- Action: New job `ai-eval` added to `nightly-eval.yml` triggered weekly (Sunday 03:00 UTC) and on `workflow_dispatch`; uses `ARIA_AI_API_KEY` and `ARIA_MULE_HOST` secrets
- Expected: Job runs `python3 scripts/score-eval-set.py --config rules+ai evals/expected/stockwise-discovery.yml`; commits result file on completion; exits 2 on regression (`false_contact_rate >= 0.20`) which fails CI
- Must not: Run `rules+ai` on every push to main; share concurrency group with the `rules` job
- Verification: `nightly-eval.yml` contains a second job with `cron: "0 3 * * 0"` and `--config rules+ai`; `python3 tests/aria-dwtest.py` exits 0
- Priority: Required
- Status: approved

---

### AC-135: ADR-0003 verdict recorded based on comparison evidence
- Seller case: None (architecture decision)
- Scenario: `--compare` table shows all 3 configs with real numbers
- Action: Abdullah reviews the table
- Expected: `docs/adr/ADR-0003-verifier.md` updated with a **Verdict** section stating one of: (a) verifier adopted — `unsupported_claim_rate` dropped ≥ 0.05 and `false_contact_rate` did not rise and cost ≤ 2× `rules+ai`; (b) verifier deferred — did not meet threshold; (c) verifier rejected — cost or accuracy made it worse. Verdict includes the actual comparison numbers.
- Must not: Record a verdict before the comparison numbers exist; Claude records the verdict without Abdullah's decision
- Verification: `docs/adr/ADR-0003-verifier.md` contains a `## Verdict` section with one of the three outcomes and the comparison table row values
- Priority: Required
- Status: approved
