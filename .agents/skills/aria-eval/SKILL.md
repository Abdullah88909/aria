---
name: aria-eval
description: Run ARIA's seller-case evaluation. Score labelled cases with deterministic graders first, then report accuracy, pass^k, unsupported claims, cost and latency. Use to compare rules, AI, and AI plus verifier on the same cases.
model: sonnet
effort: medium
---

# aria-eval

Adapted from ECC `skills/eval-harness` and `skills/agent-eval` (github.com/affaan-m/ECC, MIT, commit 4adeee6).
Changed for ARIA: expected answers in `evals/expected/` belong to Abdullah. This skill reads them and
never edits them.

## Steps

1. Run the scorers on the labelled cases: `python3 scripts/score-eval-set.py` and
   `python3 scripts/validate-eval-set.py`. Read their output; do not re-score by hand.
2. For each case, record: action expected, action returned, correct or not, unsupported claims,
   cost (tokens or spend), latency.
3. Run each configuration on the same cases: rules only, rules plus AI, rules plus AI plus verifier.
   Say which configuration ran. Do not mix results from different runs without saying so.
4. Report:
   - false Contact rate (the costly error), missed worthwhile accounts
   - unsupported claims per draft
   - pass^k on the deterministic paths (the same case passes k times in a row)
   - cost and latency per accepted recommendation

## Rules

- Deterministic graders first. A model judge grades only what a test cannot (claim support, tone).
- Never edit `evals/expected/**`. If a label looks wrong, say so in the report and wait for Abdullah.
- Never call a live provider unless the run is the Phase 7b live check and Abdullah has approved it.
- A run with fewer cases than planned is reported as partial, not as a result.
- Report under 300 words, with the results table and file references.
