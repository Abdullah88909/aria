# Phase 6 — Nightly eval, buyer-role map, reply-to-next-step (AC-105–107)

## Goal

Complete the remaining Phase 6 scope: automate regression detection, surface the most
likely buyer role from the matched trigger, and turn the pipeline action into a one-line
next step a rep can act on immediately.

## In scope

- GitHub Actions cron workflow that runs `--config rules` nightly and fails CI on regression
- `pipeline-buyer-role.dwl` — deterministic role mapping from matched trigger hypothesis
- `pipeline-next-step.dwl` — action → one-line next step string
- Both new fields added to `pipeline.analysis` in the ask response (additive)

## Out of scope

- Scraping contacts or enriching named people (plan A6 hard rule)
- AI-generated role suggestions (DW rules only for this AC set)
- Slack alerts (Phase 7)
- `--config rules+ai` nightly run (requires live gateway key in CI)

## Assumptions — to confirm

1. The nightly eval workflow commits the results file to the branch; no external storage needed.
2. `matched_triggers` from `signal-disqualifier-check.dwl` is the right source for buyer-role
   inference; the mapping table is seeded with Stockwise trigger hypotheses.
3. `next_step` for `research` uses the first `evidence_against` type to make it specific;
   falls back to generic text if `evidence_against` is empty.

---

### AC-105: Nightly eval CI workflow
- Seller case: none (ops/CI)
- Scenario: `evals/expected/stockwise-discovery.yml` exists; `scripts/score-eval-set.py` is on `main`
- Action: GitHub Actions cron fires at 02:00 UTC every day; also runs on push to `main`
- Expected: workflow runs `python3 scripts/score-eval-set.py --config rules evals/expected/stockwise-discovery.yml`; writes `evals/results/<date>-rules.yml`; exits 0 when `false_contact_rate < 0.20`; exits non-zero (CI red) when `false_contact_rate >= 0.20`
- Must not: call any external API; must not write to Salesforce; must not send email; must not overwrite an existing result file for the same date
- Verification: `.github/workflows/nightly-eval.yml` present; CI log shows `accuracy=100.0%` and exit 0 on current fixture
- Priority: Required
- Status: approved

---

### AC-106: Buying-group map — buyer role from matched trigger
- Seller case: 1 (Harbor & Pine — "new locations → inventory spread")
- Scenario: `pipeline-analysis.dwl` has run; `vars.pipelineDisqCheck.matched_triggers` contains at least one matched trigger
- Action: `pipeline-buyer-role.dwl` receives `{matched_triggers, account, icp_result}`
- Expected: for a `news_mentions` trigger with hypothesis containing "new location" or "inventory", output is `{buyer_role: "Head of Operations", trigger_hypothesis: "<matched hypothesis>", confidence: "inferred"}`; when no triggers matched, output is `{buyer_role: null, trigger_hypothesis: null, confidence: "unknown"}`; `buyer_role` appears in `pipeline.analysis` in the ask response
- Must not: make any HTTP call; must not read Salesforce Contacts; must not invent a named person — role strings only
- Verification: `python3 tests/aria-dwtest.py` gains `check_pipeline_buyer_role` — runs Harbor & Pine fixture (matched trigger present) and a no-trigger fixture; asserts correct role and null respectively; exits 0
- Priority: Should
- Status: approved

---

### AC-107: Reply-to-next-step — action → one-line next step
- Seller case: cases 1–5 (all five actions exercised)
- Scenario: `pipeline-analysis.dwl` has run; `action` is one of `contact`, `research`, `watch`, `hand_to_owner`, `skip`
- Action: `pipeline-next-step.dwl` receives `{action, reason, readings, buyer_role, account_name}`
- Expected: returns `{next_step: <string>}` where:
  - `contact` → `"Send an introductory email to the {buyer_role} at {account name}"` (falls back to `"Send an introductory email"` when `buyer_role` is null)
  - `research` → `"Confirm {first evidence_against type, humanised} before next contact"`
  - `watch` → `"Set a 30-day reminder — revisit when a new buying signal appears"`
  - `hand_to_owner` → `"Route to the account owner — do not send cold outreach"`
  - `skip` → `"Remove from active list — {reason summary, ≤ 10 words}"`
  - `next_step` appears as a top-level field in `pipeline.analysis` in the ask response
- Must not: produce an empty string for any valid action; must not expose internal variable names or DW syntax in the output string
- Verification: `python3 tests/aria-dwtest.py` gains `check_pipeline_next_step` — runs all five action variants; asserts non-empty string and correct prefix for each; exits 0
- Priority: Required
- Status: approved
