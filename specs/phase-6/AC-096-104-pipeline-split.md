# Phase 6 — AI judgment pipeline split and eval harness (AC-096–104)

## Goal

Split the monolithic `aria-ask` agentic loop into four independently-measurable
sub-steps — research, analysis, verification, drafting — so each can be timed,
costed, swapped, or skipped, and so the eval can compare configurations
(rules only / rules+AI / rules+AI+verifier) on the existing 40 labelled fixture
cases.

## In scope

- Pipeline manifest added to the `aria-ask` response (additive, backward-compatible)
- Four new DataWeave/sub-flow scripts: `pipeline-research`, `pipeline-analysis`,
  `pipeline-verification`, `pipeline-draft`
- `score-eval-set.py` gains `--config` and `--compare` flags
- Comparison report emitting the five Phase-6 exit metrics

## Out of scope (later AC sets in this phase)

- Buying-group map (plan item 8 / A6)
- Reply-to-next-step
- Career-page full fetch and Crunchbase API (Phase 6+, only if eval shows a gap)
- Nightly schedule trigger (follow-on after eval harness is green)

## Assumptions — to confirm

1. ~~Research still uses the Vercel AI Gateway (not direct Anthropic API); drafting likewise.~~ [revised 2026-11-24: migrated to direct Anthropic API during Phase 6 deploy; gateway is no longer used.]
2. Analysis and verification remain offline DataWeave — no HTTP calls in those steps.
3. `score-eval-set.py` can be extended in-place with `--config` and `--compare` flags.
4. A "mock" run of the full pipeline uses `ARIA_AI_MOCK=true` to stub the AI steps
   (consistent with the existing `--mock` flag behaviour in score-eval-set.py).

## Risk table

| Risk | Mitigation |
|---|---|
| `aria-ask` callers break when `pipeline` is added | AC-101 explicitly tests backward compat on the existing shape |
| 40×3 = 120 live model calls per eval run is expensive | `--config rules` is fully offline; live configs gated behind explicit invocation |
| Verifier adds latency that doesn't improve accuracy | AC-104 comparison report makes the trade-off visible; ADR-0003 is the decision gate |

## Rollback criterion

If the pipeline split causes any existing `aria-dwtest.py` check to fail, revert
`pipeline-*.dwl` changes and restore the original `ask.xml` loop. The `pipeline`
key can be removed without touching any other ask response field.

---

### AC-096: Pipeline manifest in ask response
- Seller case: none (structural change)
- Scenario: `POST /api/v1/ask` returns a recommendation today
- Action: an ask request is made for Harbor & Pine with the standard fixture
- Expected: the response body contains a top-level `pipeline` object with four keys —
  `research`, `analysis`, `verification`, `draft` — each containing at minimum
  `latency_ms: <integer>` and `provider: <string>`; `model_used` is present and
  nullable (null for deterministic steps)
- Must not: change any existing key in the ask response; must not add `pipeline` with
  missing or extra keys; must not break callers that ignore unknown fields
- Verification: extend `tests/aria-dwtest.py` with `assert_pipeline_manifest_shape` —
  runs offline against a fixture response; exits 0
- Priority: Required
- Status: approved

---

### AC-097: Research sub-flow is independently callable
- Seller case: 1 (Harbor & Pine — standard happy path)
- Scenario: an account name and seller config exist; no analysis or drafting has run
- Action: `aria-pipeline-research` sub-flow is invoked directly (MUnit test, HTTP connector mocked)
- Expected: the sub-flow returns a `research_pack` object containing
  `source_passages: [...]` (array, may be empty on mock), `tools_used: [...]`,
  and `usage: {input_tokens, output_tokens}`; it does not invoke
  `aria-pipeline-analysis`, `aria-pipeline-verification`, or `aria-pipeline-draft`
- Must not: call any sub-flow beyond research; must not write to Salesforce;
  must not log any key or secret
- Verification: MUnit test `PipelineResearchTest` with mocked HTTP — asserts output
  shape and that no other sub-flow is referenced in the execution; passes in
  `mvn -B -ntp test`
- Priority: Required
- Status: approved

---

### AC-098: Analysis sub-flow is stateless and offline
- Seller case: cases 1–5 (anchor set)
- Scenario: a `research_pack` fixture and seller config are provided as input
- Action: `pipeline-analysis.dwl` runs against the five anchor fixtures
- Expected: for each fixture, the DW script returns four readings (`fit`, `timing`,
  `relationship`, `authority`) and an `action` matching the expected value in
  `evals/expected/stockwise-discovery.yml`; `what_would_change` is a non-empty string
- Must not: make any HTTP call; must not read from Object Store or Salesforce;
  must not vary between two calls with the same input
- Verification: `python3 tests/aria-dwtest.py` gains `check_pipeline_analysis` —
  runs all five anchors offline; exits 0 when all five match; exits 1 on any mismatch
- Priority: Required
- Status: approved

---

### AC-099: Verification sub-flow catches stale and unsupported claims
- Seller case: 2 (Ridgeline Outdoor — stale signal trap)
- Scenario: `pipeline-analysis.dwl` output for Ridgeline Outdoor includes a timing
  claim derived from a 2-year-old repost (event_date = 2024-02, publication_date = 2026-04)
- Action: `pipeline-verification.dwl` receives that analysis output and the matching
  research_pack
- Expected: the verification output contains a `claim_verdicts` array; the entry for
  the timing claim has `verdict: "unsupported"`, `event_date: "2024-02"`,
  `pub_date: "2026-04"`
- Must not: make any HTTP call; must not change the action field (reads but does not
  write action); must not emit `verdict: "supported"` for a claim whose event_date
  predates pub_date by > 180 days
- Verification: `python3 tests/aria-dwtest.py` gains `check_pipeline_verification_stale` —
  runs the Ridgeline fixture offline; asserts verdict = unsupported on the timing claim;
  exits 0
- Priority: Required
- Status: approved

---

### AC-100: Draft claim map — unsupported claims become questions
- Seller case: 2 (Ridgeline Outdoor)
- Scenario: `pipeline-verification.dwl` has marked the timing claim
  `verdict: "unsupported"`; `pipeline-draft.dwl` receives the full analysis +
  claim_verdicts + seller config
- Action: `pipeline-draft.dwl` runs against the Ridgeline fixture
- Expected: the draft response includes a `claim_map` array; every entry for a sentence
  that asserted the stale expansion has `type: "question"` and `verdict: "unsupported"`;
  no `type: "assertion"` entry references that claim; the draft text does not state
  the expansion as fact
- Must not: produce a `type: "assertion"` entry that maps to a `verdict: "unsupported"`
  claim_verdict; must not omit `claim_map` from the output
- Verification: `python3 tests/aria-dwtest.py` gains `check_pipeline_draft_claim_map` —
  runs Ridgeline fixture; asserts no assertion-with-unsupported-verdict pair; exits 0
- Priority: Required
- Status: approved

---

### AC-101: Backward-compatible ask response
- Seller case: none (regression guard)
- Scenario: existing code calls `POST /api/v1/ask` and reads `recommendation.action`,
  `recommendation.readings`, `recommendation.evidence`
- Action: `aria-ask` runs with the new pipeline split in place
- Expected: all keys present in the ask response before this phase are still present
  and have the same types; `pipeline` is a new top-level key that did not exist before;
  existing DW test assertions continue to pass without modification
- Must not: rename, remove, or change the type of any key that was present in the ask
  response before Phase 6; must not gate the response on a feature flag
- Verification: `python3 tests/aria-dwtest.py` runs without any changes to assertions
  written before this phase; all existing checks pass; exits 0
- Priority: Required
- Status: approved

---

### AC-102: Eval harness — `--config rules` runs offline and exits 0
- Seller case: all 40 (full fixture set)
- Scenario: `evals/expected/stockwise-discovery.yml` contains 40 labelled cases;
  Mule is not running
- Action: `python3 scripts/score-eval-set.py --config rules evals/expected/stockwise-discovery.yml`
- Expected: script runs the DataWeave analysis rules against all 40 fixture cases without
  any HTTP call; writes `evals/results/<date>-rules.yml` with `action_accuracy`,
  `false_contact_rate`, `missed_known_good_count`; exits 0; total runtime < 30 seconds
- Must not: make any HTTP call; must not write to Salesforce; must not overwrite a
  results file for the same date
- Verification: CI runs this command on every push to `feat/phase-6-eval`; exit code
  checked; result file shape validated by `validate-eval-set.py`
- Priority: Required
- Status: approved

---

### AC-103: Eval harness — `--config rules+ai` runs and writes per-case costs
- Seller case: all 40
- Scenario: Mule is running in mock AI mode (`ARIA_AI_MOCK=true`) or live with
  the Vercel Gateway key
- Action: `python3 scripts/score-eval-set.py --config rules+ai evals/expected/stockwise-discovery.yml`
- Expected: script invokes the research and drafting sub-flows for each case; writes
  `evals/results/<date>-rules+ai.yml` with per-case `latency_ms`, `model_used`,
  `input_tokens`, `output_tokens`, `cost_usd`; also writes aggregate `mean_latency_ms`
  and `total_cost_usd`; exits 0 on success, exits 2 if `false_contact_rate` ≥ 0.20
- Must not: write to Salesforce; must not send email; must not store API keys in the
  results file
- Verification: manual run with `ARIA_AI_MOCK=true`; result file inspected for shape;
  exit code checked
- Priority: Should
- Status: approved

---

### AC-104: Comparison report emits the five exit metrics
- Seller case: none (reporting)
- Scenario: `evals/results/` contains at least one `*-rules.yml` file
  (live configs optional)
- Action: `python3 scripts/score-eval-set.py --compare`
- Expected: script reads all result files for the most recent date per config; prints
  a plain-text table with columns:
  `config | false_contact_rate | missed_known_good | unsupported_claim_rate | cost_usd | mean_latency_ms`;
  exits 0; `unsupported_claim_rate` is printed as `—` for configs without a verifier step
- Must not: modify any result file; must not exit non-zero when only the `rules` config
  file is present (live configs are optional)
- Verification: `python3 scripts/score-eval-set.py --compare` runs in CI using the
  committed `rules` result fixture; output checked for expected column headers; exits 0
- Priority: Required
- Status: approved
