---
name: aria-loop-check
description: Review a proposed /goal, /loop, /schedule or plan-build-judge loop against the five loop failure modes and ARIA's red lines before it runs. Use whenever someone is about to start a loop, or asks whether a loop is safe.
model: sonnet
effort: medium
---

# aria-loop-check

Adapted from ECC `skills/loop-design-check` (github.com/affaan-m/ECC, MIT, commit 4adeee6).
Shortened, and ARIA's red lines added. ECC credits Wiener's two-level feedback and the
plan/build/judge pattern from "Loops explained" and "Loop Engineering".

**Premise:** the machine is good at grinding toward a goal. It cannot judge whether the goal is right.
Judgment stays with Abdullah; execution can loop.

## Step 0 — should this be a loop at all?

Veto if any is false: the check can be automated; the agent can run it and see the result;
the turn budget can take it; the task is not a one-off that is faster by hand.

## Step 1 — the five failure modes (a hit on any row = send it back)

| # | Failure mode | Question | Fix |
|---|---|---|---|
| 1 | Platitude goal → spins | Can one command say done yes/no? | Rewrite as a decidable condition (exit code, count, diff) |
| 2 | Self-graded → "looks fine" | Is the judge the builder, or "looks right"? | Judge = `scripts/verify.sh` / CI / a separate agent with no builder context |
| 3 | Goodhart → deletes the test | Is there a "must NOT" boundary next to the done condition? | Add it: no test deleted/weakened, no edits to judge-owned files |
| 4 | Counts on asking mid-run | Does anything need clarification at runtime? | Settle every question before launch |
| 5 | Stale context | Are CLAUDE.md, specs and memory current? | Refresh before launch |

## Step 2 — ARIA red lines (violate any = not allowed to run)

- A **turn cap** is written down (default: 5 for `/goal`, 3 failed rounds for plan-build-judge, 6 iterations for `/loop`), and hitting it means stop and ask Abdullah.
- **Build mode is on** for build loops (`ARIA_LOOP=build` or `.claude/state/loop` = `build`), so the goalposts hook locks `specs/**`, `evals/expected/**`, CI gates, the canary and the hooks.
- The loop **never** sends email, writes to a non-dev org, deploys, merges, pushes to `main`, or edits acceptance criteria.
- Self-modifying loops get stricter review, not looser.

## Output

```
LOOP CHECK: <name>
Goal (decidable?):      <one command + expected result>   OK / HIT #1
Boundary (must NOT):    <list>                             OK / HIT #3
Judge (independent?):   <what judges>                      OK / HIT #2
Clarifications pending: <none / list>                      OK / HIT #4
Context fresh:          <yes / what is stale>              OK / HIT #5
Turn cap:               <N, then escalate>                 OK / MISSING
Build mode lock:        <on / off / n/a>                   OK / MISSING
Red lines:              <none touched / which>             OK / VIOLATED
VERDICT: RUN / SEND BACK (<reasons>)
```

## Worked example (deliberately bad)

`/goal make the tests pass` with no cap → HIT #1 (no single command named), HIT #3 (nothing stops
deleting a failing check), HIT #2 if the builder decides it is done, MISSING turn cap → SEND BACK.
Fixed: "`python3 tests/test_dwtest_exit.py` exits 0 AND `python3 tests/aria-dwtest.py` exits 0;
must not edit the canary or delete/weaken any check; judge = those exit codes; cap 5 turns; build mode on."
