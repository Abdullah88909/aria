# Phase 5 — Inbound crossover and Save to Salesforce

**Date:** 2026-11-23
**Phase:** 5 — Inbound and crossover

---

## Concept

Phase 5 solves two distinct problems that share a Salesforce write:

1. **Save to Salesforce**: a rep finds a company in the ARIA discover console and wants to
   track it in the CRM without re-running Clay. One click creates or updates a Salesforce
   Account from the discover result.

2. **Inbound crossover**: a demo request arrives while a cold outreach draft is already
   pending for the same company. ARIA must hold the draft (not send cold email to someone
   who just asked for a demo) and record the inbound event with correct timeline ordering.

---

## Save to Salesforce in my own words

The endpoint (`POST /api/v1/account/create`) is deliberately lightweight. It does not call
Clay. It takes the data the rep already sees — company name, domain, score, tier — and
either creates a new Salesforce Account or recognises the domain already exists and
returns the existing Account ID without overwriting any rep-entered data.

The idempotency rule is strict: if the domain already exists, Mule sends only `{Id}` to
Salesforce — no field overwrites. The rep's own edits to Name, Description, or any other
field survive. ARIA tracks; it does not overwrite.

The Next.js button (`SaveToSalesforceButton`) shows the state inline: saving → saved with
a Salesforce link, or an error message. It never breaks the discover panel.

---

## Inbound crossover in my own words

When a demo request arrives at `POST /api/v1/inbound/request`, ARIA does five things in
order:

1. **Extract** the domain from the sender email address (everything after `@`, lowercased).
2. **Match** the domain against Salesforce Accounts. One exact match = confident. Zero or
   two-or-more = ambiguous.
3. **Check** for outreach records on the matched Account. Classify each one:
   - `Draft` or `Approved` → holdable (the email hasn't left yet)
   - `Claimed`, `Dispatching`, or `Delivered` → inbound_after_outbound (too late to hold)
   - `Voided`, `Replied`, `Failed` → irrelevant, ignore
4. **Update** each holdable record to `OnHold` in Salesforce.
5. **Create** one `ARIA_Inbound_Request__c` record with the full context.

The response tells the caller what happened: `{match, action, held_count, account_id,
inbound_id, correlation_id}`.

---

## The two race conditions

**Race 1 — request before send:** inbound arrives while the draft is still Draft or
Approved. ARIA wins: the draft is held before it can be dispatched. The hold update fires
before the response returns.

**Race 2 — request after send:** inbound arrives after the draft reached Claimed,
Dispatching, or Delivered status. ARIA cannot un-send. It records `inbound_after_outbound`
so the rep can see the timeline: outbound left first, then the inbound arrived.

The key design decision was treating `Claimed` as already in-flight (not holdable). Claimed
means the dispatch lock is taken — the Mule dispatch flow has already started sending.
Trying to also write `OnHold` would create a concurrent-write race with the dispatch flow
updating the same record. The safer choice: label it `inbound_after_outbound` and let the
rep decide what to do next.

---

## What Phase 5 also found (Phase 3 gaps)

Auditing Phase 5 exposed two Phase 3 deliverables that were in scope but never built:

- **Route field** (`Route__c` on `ARIA_Recommendation__c`): how ARIA recommends reaching
  the account — cold outreach, warm intro, inbound follow-up, research only, or none.
  Derived from Action + Relationship by `recommendation-route.dwl`.

- **Monday queue** (`ariaQueue` LWC): a rep's top-5 accounts for the day, ranked by action
  (Contact first, then Research, Watch, Skip), with a click-to-navigate link to each
  Account. Apex `getRepQueue` queries with `WITH USER_MODE` so each rep sees only their
  own accounts.

Both were built on `feat/phase-3b-route-and-queue`. The crm-sync flow now also writes
`ARIA_Recommendation__c` for the first time — this was the missing piece that made the
LWC show real data instead of "No ARIA analysis yet."

---

## What surprised me

**CRM-derived signals were never wired.** `decision-action.dwl` and `decision-readings.dwl`
existed from Phase 2 but were called by zero Mule flows. The LWC was reading
`ARIA_Recommendation__c` records that nothing ever created. The Phase 5 audit found this:
three flows, three DWL files, and zero callers. The Phase 3b work wired the full pipeline
for the first time.

**DataWeave `type` is a reserved word.** `{type: "none"}` causes a parse error. The fix
is to quote it: `{"type": "none"}` and access it as `rel."type"`. This bit a DWL file
(`crm-relationship.dwl`) and was caught immediately by the test harness.

---

## Verification for Phase 5 exit criteria

- Race tests pass: `AC-070–073` in `tests/aria-dwtest.py` cover all four hold/no-hold paths
- Save to Salesforce: `AC-060–065` cover validate → match → upsert → response
- Full suite: 68 DataWeave tests, all pass (`RESULT: ALL PASS`)
- Mule graph: `POST /api/v1/inbound/request` and `POST /api/v1/account/create` both present
- Web typecheck: passes

---

## Next question going into Phase 6

Phase 6 is AI judgment and evaluation — running 30–50 seller cases and comparing the
deterministic rules against Claude's recommendations. The question is: on which cases does
Claude do better, and why? The DataWeave rules will be the baseline. If Claude can't beat
them, the rules stay. If it does beat them, what did it see that the rules missed?
