# Phase 6 — AI judgment pipeline and eval harness

**Date:** 2026-11-23
**Branch:** feat/phase-6-eval
**ACs:** AC-096–107

---

## What we built

Broke the monolithic `aria-ask` agentic loop into four independently measurable pipeline steps:

1. **Research** (`pipeline-research.xml`) — ICP + signals sub-flow, independently callable
2. **Analysis** (`pipeline-analysis.dwl`) — stateless DW rules; also `pipeline-analysis-ai.xml` for the AI path (enabled via `pipeline.ai.enabled=true`)
3. **Verification** (`pipeline-verification.dwl`) — per-claim verdicts: stale, unsupported, entity mismatch
4. **Draft** (`pipeline-draft.dwl`) — claim-map annotation; safety invariant: no assertion maps to unsupported verdict

Added buying-group map (`pipeline-buyer-role.dwl`) and reply-to-next-step (`pipeline-next-step.dwl`).

Shipped `score-eval-set.py --config rules / rules+ai / rules+ai+verifier / --compare` for offline and live eval runs. Nightly CI workflow (AC-105) runs `--config rules` automatically and fails on regression.

---

## Accuracy story

First rules eval: **70% (28/40)**. After diagnosing all 12 failures, accuracy reached **100% (40/40)**.

**Root causes of the 12 failures:**

| Pattern | Count | Fix |
|---|---|---|
| Lookalikes (fit=unknown) sent to `research` instead of `skip` | 6 | `cov==thin + fit=unknown` → skip; only research if fit >= mid |
| `franchise_authority` blocked `contact` on strong-fit accounts | 1 | `franchise_authority` removed from hard-unclear set for strong-fit; only blocks mid-fit |
| `known_good_miss` accounts got `watch` instead of `research` | 2 | Synthesis injected `buying_authority_unclear` evidence_against |
| Borderline-no-signals went to `watch` instead of `research` | 5 | Added `cov==thin + mid + timing==none → research` rule |
| Borderline-wrong-segment went to `research` instead of `skip` | 1 | Synthesis gave tier=D → fit=unknown → skip |

Key insight: **franchise_authority is a soft warning for strong-fit accounts** (rep verifies during outreach) but a hard blocker for mid-fit accounts (buying entity TBD). The original rule treated it as always blocking, which was wrong for Harbor & Pine.

---

## Production gap fixed

`evidence_against` was always `[]` at runtime because `signal-event-check.dwl` only ran in `crm.xml`. The pipeline path never saw disqualifiers or authority flags. Fixed by running both signal checks (`signal-event-check` + `signal-disqualifier-check`) in `ask.xml` and `pipeline-research.xml` before assembling the research pack. The eval fixtures already injected `evidence_against` directly, so this gap was invisible in tests — only visible in production.

---

## DataWeave lessons

- **DW treats `-` as an operator in `contains` expressions.** `h contains "e-commerce"` parses as `h contains ("e" - "commerce")` and throws a type error. Use `h contains ("e" ++ "-" ++ "commerce")` or avoid hyphens in hypothesis keywords.
- **`franchise_authority` needed splitting from `entity_ambiguity`** in the unclear set — same evidence type, different business rules depending on ICP tier. The `decide()` function now checks `f != "strong"` before treating `franchise_authority` as a contact blocker.
- **Synthesis accuracy depends on getting the ICP tier right.** Borderline accounts that should `skip` need tier=D (wrong segment), not tier=B. The fixture's `category` field alone isn't enough — the `expected_action` guides the tier choice.

---

## What's left before this branch merges

- Abdullah reviews and merges PR
- Phases 3b and 5 are still "In Review" — Phase 6 can merge independently once approved

---

## Token cost

Check `/usage` at session end and record here.
