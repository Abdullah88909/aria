# ADR-0003 — Eval comparison: rules vs rules+ai vs rules+ai+verifier

**Status:** Draft — pending comparison run results (see AC-135)
**Date:** 2026-11-24
**Decider:** Muhammad Abdullah

---

## Context

ARIA has three pipeline configurations that trade off cost, latency, and accuracy:

| Config | What runs | Approx cost / account |
|---|---|---|
| `rules` | DataWeave rules only (offline) | $0.00 |
| `rules+ai` | Rules + Claude AI analysis | ~$0.001 |
| `rules+ai+verifier` | Rules + AI + claim verifier pass | ~$0.003 |

The eval fixture (`evals/expected/stockwise-discovery.yml`) has 40 labelled seller cases covering clear-fit, borderline, traps, and known-good-miss accounts. Each case has an `expected_action` (contact/research/watch/skip).

Five exit metrics determine which config is "good enough":

1. `action_accuracy` — fraction of accounts where actual == expected
2. `false_contact_rate` — false Contact rate on non-contact expected accounts (must stay < 0.20)
3. `missed_known_good_count` — known-good accounts where ARIA chose wrong action
4. `unsupported_claim_rate` — fraction of AI claims unsupported by source passages (verifier config only)
5. `mean_latency_ms` — median end-to-end latency per account

---

## Decision

> **VERDICT: TBD — Abdullah reviews comparison table from `python3 scripts/score-eval-set.py --compare` and fills in here.**

---

## Consequences

- Weekly `ai-eval` CI job (Sunday 03:00 UTC) tracks `rules+ai` drift over time (AC-134).
- `rules` config remains the nightly gate (fast, free, offline).
- If `rules+ai` false_contact_rate ≥ 0.20 → score-eval-set.py exits 2 (regression alert).

---

## How to run the comparison

```bash
# Step 1: run rules (offline, no Mule needed)
python3 scripts/score-eval-set.py --config rules evals/expected/stockwise-discovery.yml

# Step 2: run rules+ai (requires Mule running locally on port 8081)
python3 scripts/score-eval-set.py --config rules+ai evals/expected/stockwise-discovery.yml

# Step 3: run rules+ai+verifier
python3 scripts/score-eval-set.py --config rules+ai+verifier evals/expected/stockwise-discovery.yml

# Step 4: print the comparison table
python3 scripts/score-eval-set.py --compare
```
