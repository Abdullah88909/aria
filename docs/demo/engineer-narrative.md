# ARIA — Engineer narrative

> Spoken script. ≤135 words at a natural pace (~90 seconds).
> Audience: technical founder, engineering lead, or CTO.
> Anchor: ARIA selling itself to Series A–E startups.

---

ARIA is a MuleSoft backend with a Next.js console. The interesting part is the architecture.

AI appears at two points only. At the top — Claude reads a plain-English seller description and
proposes the ICP: funding stages, signals, weights. At the bottom — Claude explains why each
company made the shortlist and writes the outreach draft.

Everything in between is deterministic. Exa finds candidates. Apollo pulls dated funding events and
verifies the stage. DataWeave runs the qualification and scoring — 843 offline unit tests, exits 1
on any failure. No model call decides who passes.

The send path has a hard gate: a Salesforce trigger blocks dispatch without a human-set claim on
the record. The model can write; it cannot send.

That's the design principle: AI at the edges, verified facts in the middle, humans at the door.

---

> Word count: 134
