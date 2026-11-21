# Phase 2 — The decision model and why rules come before AI

**Date:** 2026-11-20
**Phase:** 2 — Decision model and trust fixes

---

## Concept

What Phase 2 builds and why the order matters: deterministic DataWeave rules first,
AI judgment later.

---

## The four readings in my own words

Before ARIA decides what action to take, it reads four independent things about the account:

- **Fit** — does this company match the ICP? Strong / mid / weak / unknown. Comes from the
  ICP score we already had (tier A = strong, B = mid, C/D = weak). Unknown when too much
  data is missing to trust the score.
- **Timing** — is there a trigger event happening now? Hot / warm / none / unknown. Comes
  from the signals (news, funding, hiring). Hot means strong signals, warm means some,
  none means signals ran but nothing strong, unknown means signals couldn't run.
- **Coverage** — how much of the fit picture do we actually have data for? Sufficient / thin.
  Thin when more than 40% of the weighted ICP criteria have no data.
- **Relationship** — is there already a Salesforce relationship we need to respect? None /
  customer / open opportunity / owned by another rep / opted out. For Phase 2 this comes
  from a fixture; Phase 3 reads it live from Salesforce.

---

## The six rules in my own words

The four readings feed into six rules, checked in order. First match wins:

1. If there's already a relationship (customer, open opportunity, or owned by another rep)
   → **Hand to owner**. Never cold-contact someone else's account.
2. If the contact opted out, or a disqualifier is confirmed → **Skip**.
3. If coverage is thin or buying authority is unclear (entity ambiguity, franchise) →
   **Research**. The output names the single most important unknown and the fastest way to
   resolve it.
4. Fit strong or mid, timing hot, coverage sufficient, nothing against it → **Contact**.
5. Fit strong or mid, but timing is not hot → **Watch**.
6. Everything else → **Skip**.

The order is what makes it safe. Rule 1 fires before rule 4, so a "perfect fit, hot timing"
account still routes to the owner if someone already owns it.

---

## "What would change my mind"

For every decision, ARIA flips each assumption one at a time and reports which flips
change the action. For example, for a Watch decision: "if timing became hot, action would
be Contact." For a Contact decision: "if the relationship turned out to be owned by another
rep, action would be Hand to owner."

This is the core demo moment — not just "here's the answer" but "here's exactly what
would change it."

---

## Why rules before AI

The question going into Phase 2 was: why DataWeave rules first, not just asking Claude?

The honest answer is that you can't measure whether AI is better until you have a baseline
to beat. The DataWeave rules are that baseline. In Phase 6, Claude will read the same 40
anchor accounts and make recommendations. The eval harness will score both. If Claude
beats the rules — lower false Contact rate, fewer missed accounts — Claude gets used. If it
doesn't, the rules stay. Without Phase 2, there's no way to have that conversation honestly.

The rules are also the judge. The eval set is locked so the builder can't edit it. The rules
run deterministically against that set. When AI comes in Phase 6, it's the AI being tested
against an objective score, not against the builder's opinion.

---

## What Phase 2 produced (first behaviour)

- `decision-readings.dwl` — four readings from ICP score, signals, and relationship stub
- `decision-action.dwl` — six rules in declared order, outputs action + reason
- `decision-flip.dwl` — "what would change my mind" flip computation
- Five anchor-account YAML fixtures in `evals/fixtures/phase-2/`
- 34 offline DataWeave test cases; all pass, full suite green

---

## One thing that surprised me

DataWeave's `++` operator on two objects with a shared key does not override — it keeps
both occurrences and returns the first when you access the field. So
`{relationship: "none"} ++ {relationship: "owned_and_active"}` gives back "none", not
"owned_and_active". The fix was to use explicit helper functions that rebuild the object
with one field replaced. The lesson: in DataWeave, never assume `++` on objects works like
JavaScript's spread operator.

---

## Next question going into the next Phase 2 behaviour

The five anchor accounts produce the right actions — but Harbor & Pine is Contact because
the franchise flag is manually set to empty. In reality, ARIA should detect that the new
locations are franchisee-owned and route it to Research automatically. What does it take
to check the entity itself — not just the company name, but whether the expansion event
applies to the right legal entity?
