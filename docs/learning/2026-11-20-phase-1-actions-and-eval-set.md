# Phase 1 — The four actions and why the eval set comes first

**Date:** 2026-11-20
**Phase:** 1 — Discovery and decisions

---

## Concept

Two things from Phase 1: the four ARIA actions, and why the eval set is built before any product code.

---

## The four actions in my own words

- **Contact** — almost perfect match, reach out now
- **Research** — good potential but there are gaps; find the one missing thing before contacting
- **Watch** — good fit, no trigger event yet; ARIA monitors and moves it to Contact when something changes
- **Skip** — confirmed disqualifier; waste of time right now

The sharpening on Watch: it's not just "will be hot eventually" — it's specifically waiting for a trigger event. When one appears, the account moves to Contact automatically without the rep having to check manually.

---

## Why the eval set comes before the code

If you build the code first and then write the tests, you unconsciously write tests that match what the code already does. The tests pass not because the code is right but because you designed them to fit it.

Building the eval set first — and locking it with a hook so no build loop can edit it — means there is a fixed, honest judge before anyone starts building. Phase 2's decision logic either gets the right answer on the 40 accounts or it doesn't. The builder cannot move the goalposts.

---

## What Phase 1 produced

- 40 labelled Stockwise accounts (the judge for Phases 2–7)
- Validator script — confirms the set is well-formed before every run
- Baseline scaffold — live API metrics deferred to Phase 2 when Mule runs
- Founder session template — structured notes for real reps trying ARIA with their own accounts
- ADR-0001: Salesforce as system of record (Object Store for caches only)
- ADR-0002: Claude API from Phase 2 (Haiku for extraction, Sonnet for drafting)
- ADR-0003: Inline verifier with a named sub-flow seam for Phase 6 extraction
- Native-vs-ARIA comparison table
- 60-second story anchored to the Harbor & Pine case

---

## Next question going into Phase 2

The decision logic (Contact / Research / Watch / Skip) will be built as DataWeave rules. Why DataWeave rules rather than just asking the AI to decide?
