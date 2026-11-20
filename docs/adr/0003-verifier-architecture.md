# ADR-0003: Inline verification vs a separate verifier component

**Date:** 2026-11-20
**Status:** Accepted
**Decided by:** Abdullah

## Context

Today's code checks claims against search snippets inside the main research flow.
Phase 2 upgrades this to passage-level, entity-level and date-level verification
(PLAN.md §A5). The question is whether this upgraded verification should be a
separate, independently callable Mule sub-flow, or stay inlined in the main flow.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| Inline verification | One deployment unit; lower call overhead | Harder to test in isolation; can't be called independently; can't be compared against an alternative in the eval |
| Separate verifier as a standalone Mule sub-flow | Independently testable; reusable across flows; swappable; the Phase 6 eval can compare "with verifier" vs "without" cleanly | One more moving part |

## Decision

Build the Phase 2 evidence upgrades **inline**, but leave a named sub-flow boundary
(`aria-verify-evidence`) so the verifier can be extracted in Phase 6 without a rewrite.

The Phase 6 eval runs three variants on the 40-case set:
1. No verifier (baseline)
2. Inline verifier (Phase 2 as built)
3. Standalone verifier extracted from the named sub-flow

If the standalone variant lowers false Contact rate or unsupported claims more than it
adds latency, it ships as a standalone component. Otherwise it stays inline.

## Consequences

- Phase 2 must implement the evidence upgrades inside a sub-flow named
  `aria-verify-evidence`, called by `flow-ref` from the main research flow.
  This is the extraction seam — do not inline the logic directly into the parent flow.
- The sub-flow boundary is not optional. If Phase 2 delivers verification without it,
  the AC is not met.
- Phase 6 must run all three variants on the same 40 cases before promoting or
  discarding the standalone option.
