# ADR-0004: Counterevidence does not lower timing

**Date:** 2026-11-20
**Status:** Accepted
**Decided by:** Abdullah

## Context

`decision-readings.dwl` computes four independent readings. Timing maps
`signalsSummary.total_strength` to hot / warm / none / unknown. It says nothing about whether
those signals are trustworthy — that is the job of `evidence_against`.

Phase 2 introduced `signal-event-check.dwl`, which produces `stale_signal` items when a signal
is too old, a repost, or undated. The question is whether a `stale_signal` in `evidence_against`
should lower the timing reading — for example, changing timing from "hot" to "none" when all
detected signals are stale.

There are two ways to interpret timing:

- **Raw activity reading:** "are signals firing right now?" — answered by signal strength alone.
- **Qualified activity reading:** "are trustworthy signals firing right now?" — answered by
  signal strength minus untrusted signals.

These produce different values for the same account and have different implications for the
"what would change my mind" flip computation.

## Options considered

| Option | Description | Pros | Cons |
|---|---|---|---|
| A — Keep timing pure | Timing reads signal strength only; evidence_against is a separate layer; stale signals block contact via rule 4 (`isEmpty(ea)` required) | Layers stay separate; flip computation is clean; AI reads an unmodified signal | Timing says "hot" for an account where all signals are stale — looks inconsistent |
| B — Cap timing when all signals are stale | If every detected signal has a matching `stale_signal` item, cap timing at "none" | Timing matches the qualified view | Requires correlating per-signal evidence_against items with the aggregate summary; decision-readings.dwl needs both the summary and the full signal list; coupling increases |
| C — Recompute timing from non-stale signals | Drop stale signals from the strength count; recompute timing from the remainder | Fully accurate qualified reading | Requires per-signal strength values, which the current summary shape does not carry; breaking change to the summary contract |

## Decision

**Option A: timing stays pure.**

Timing answers "is there activity?" from the data layer. Evidence_against answers "can we
trust it?" from the trust layer. Rule 4 already enforces the combination: contact requires
hot timing AND empty evidence_against. These are two separate guards, not one merged guard.

Merging them (Options B/C) produces three problems:

1. **Flip pollution.** The "what would change my mind" flip on a stale account currently
   reads: "remove stale_signal → action would be contact." That is accurate — you need a
   fresh signal. If timing were lowered to "none", the flip would read: "if timing became
   hot, action would be contact" — hiding the fact that timing is derived from the same
   stale signals. The flip would appear to offer two separate paths (freshen timing OR remove
   stale_signal) where only one real path exists.

2. **Layer coupling.** `decision-readings.dwl` reads the signals summary (an aggregate). To
   lower timing it would need per-signal evidence_against data, which is produced by a
   separate check file. That is a dependency inversion: a reading layer pulling from a check
   layer.

3. **Phase 6 AI confusion.** When AI reads the readings, timing = "none" means "no signals
   ran or nothing strong detected." If timing is artificially lowered to "none" because
   signals are stale, the AI sees the same value for two very different situations and cannot
   distinguish them. Keeping timing pure gives AI the raw signal-strength picture; the
   evidence_against list gives the quality picture — both inputs, not one merged signal.

## Consequences

- `decision-readings.dwl` does not change. Timing is always computed from
  `signalsSummary.total_strength`.
- Stale signals produce `stale_signal` items in `evidence_against`. These block contact
  via rule 4 and route to watch via rule 5. They do not modify the timing reading.
- The flip computation for a stale account correctly shows: "remove stale_signal →
  action would be contact." No second path through timing exists.
- If a future phase adds per-signal strength values to the summary contract, Option B
  becomes viable. That change requires its own ADR.
