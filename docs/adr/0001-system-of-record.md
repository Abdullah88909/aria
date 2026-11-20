# ADR-0001: System of record for durable business state

**Date:** 2026-11-20
**Status:** Accepted
**Decided by:** Abdullah

## Context

ARIA currently stores all durable state (decisions, evidence, outreach drafts, approval records)
in MuleSoft Object Store. Object Store is a key-value cache: it has no access control model,
no audit history, no native reporting, and no way to surface data inside Salesforce where the
rep works. Every decision ARIA produces must be acted on by a rep in Salesforce — yet today
none of the state lives there.

Two questions needed a decision:
1. Where does durable business state live?
2. What is `aria-web` for?

## Options considered

| Option | Pros | Cons |
|---|---|---|
| Keep Object Store as the system of record | No migration work | No permissions, no audit trail, no Reports/Flow/Tableau, no Salesforce visibility, doesn't scale past 1 rep |
| Move durable state to Salesforce custom objects; Object Store becomes cache only | Permissions, Reports, Flow and history come for free; rep acts where data lives; one source of truth | Requires `aria-sf/` SFDX project (Phase 3 work); Object Store migration needed |
| Hybrid: keep Object Store but sync to Salesforce | Avoids migration | Two sources of truth; sync drift is a known failure mode; doubles reconciliation complexity |

## Decision

Move all durable business state — Recommendation, Evidence Item, Correction, Outreach Draft,
Approval, Delivery Attempt, Inbound Request — into Salesforce custom objects (Phase 3).
Object Store keeps caches only: Clay/Tavily responses and in-flight token budgets.

`aria-web` becomes the **discovery workbench**: describe your business, review the ICP, run
discovery, sort accounts into Verified / Needs research / Rejected, run deep research, and
draft outreach. It works before an account exists in Salesforce and serves as the "bring five
accounts" trial for prospects without a Salesforce org. It is not the rep's primary surface
for a live account.

One decision engine in Mule serves both surfaces. Neither surface computes decisions itself,
so they cannot disagree.

## Consequences

- Phase 3 adds `aria-sf/` (custom objects, permission sets, LWC, Flows, Apex).
- The current Object Store schema must be preserved and documented before Phase 3 begins,
  to allow a clean migration.
- `aria-web` retains its current full role through Phase 2; the surface change takes effect
  only when Salesforce objects are live in Phase 3.
- MuleSoft production licensing is the main cost unknown for this architecture. Confirm
  pricing before Phase 3 begins; if cost is prohibitive, revisit whether Mule can be
  replaced with a lighter integration layer without losing the DataWeave verification logic.
