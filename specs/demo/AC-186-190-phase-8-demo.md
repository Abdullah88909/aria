# Phase 8 — Demo and story (AC-186–190)

**Goal:** A reproducible scripted demo of the full ARIA seller workflow using a real ICP, two
audience-specific narratives, and one live approved send to a test inbox.

**Seller:** ARIA
**Product:** End-to-end GTM AI — ICP discovery, buying signal detection, right-person finder,
automated outreach
**Demo ICP:** Series A–E startups that need to build or scale their GTM motion
**Buying signals:** hiring for Sales/GTM roles, recently raised a round, founder still doing sales
**Right person:** Founder, Head of Sales, VP GTM, CRO
**Live send to:** `muhammadbadullahdulli1234@gmail.com`

**In scope:** ICP saved in aria-web, live discovery via Exa + Apollo + Anthropic (all keys set in
Runtime Manager), demo script doc, manager narrative, engineer narrative, one real approved send.

**Out of scope:** mock mode for the demo, real recipient email, Salesforce writes outside `aria-dev`.

**Assumptions confirmed:**
- `intent.stages = ["Series A","Series B","Series C","Series D","Series E"]`
- `gmail.senderEmail = muhammadabdullahdulli1234@gmail.com` sends to `muhammadbadullahdulli1234@gmail.com`
- Demo runs from aria-web (not curl) for the manager version

---

### AC-186: Demo ICP saved and validates against live providers
- Seller case: ARIA selling to Series A–E startups
- Scenario: aria-web ICP setup page; all provider keys live in Runtime Manager
- Action: Save buyer profile — `buyer`: "B2B SaaS startups building their GTM motion", `offer`:
  "End-to-end GTM AI — finds companies, signals, right people, and sends outreach",
  `stages`: ["Series A","Series B","Series C","Series D","Series E"],
  `signals`: ["hiring for Head of Sales","hiring for VP GTM","recently raised","founder still doing sales"],
  right person titles: ["Founder","Head of Sales","VP GTM","CRO"]
- Expected: Profile saved with a stable ID; `icp-validate.dwl` returns no errors; `intent.stages`
  and `intent.signals` both non-empty
- Must not: Reject valid stages or signals; require mock mode
- Verification: Save returns HTTP 200 with profile ID; retrieving the same ID returns identical
  intent fields
- Priority: Required
- Status: approved

---

### AC-187: Live discovery returns qualified Series A–E GTM startups with explanations
- Seller case: ARIA selling to Series A–E startups
- Scenario: Demo ICP from AC-186 saved; Exa, Apollo, Anthropic keys live
- Action: Run discovery with the saved profile ID; `limit=10`
- Expected: ≥3 companies returned; each has `qualification.pass=true` (confirmed Series A–E via
  Apollo dated funding event); `why.lines` non-empty (Claude explains fit); ≥1 company has a named
  contact (Founder/Head of Sales/VP GTM/CRO) from Apollo people lookup
- Must not: Return companies outside Series A–E that passed qualification; return an empty `why`
  explanation
- Verification: Manual run in aria-web returns ranked list; at least one result has funding stage +
  contact + why explanation all populated; CI smoke test passes
- Priority: Required
- Status: approved

---

### AC-188: Demo script document covers the full flow
- Seller case: ARIA selling to Series A–E startups
- Scenario: Abdullah opens `docs/demo/script.md` before presenting
- Action: Follows six numbered steps in aria-web
- Expected: Steps are: (1) open ICP setup, enter GTM startup profile, save; (2) run discovery, see
  ranked list with funding stages; (3) open top company — see score, why explanation, "what would
  change my mind"; (4) ask ARIA a follow-up question; (5) generate outreach draft to
  Founder/Head of Sales; (6) approve draft in aria-web. Each step has: what to click/type, what to
  say out loud (≤2 sentences), what the audience sees.
- Must not: Require CLI or curl for the manager version; skip the "what would change my mind" moment
- Verification: Abdullah completes all six steps in ≤8 minutes on first run; no HTTP errors
- Priority: Required
- Status: approved

---

### AC-189: 90-second manager narrative
- Seller case: none
- Scenario: Abdullah is about to pitch ARIA to a non-technical founder or investor
- Action: Opens `docs/demo/manager-narrative.md`, delivers it
- Expected: ≤135 words. Covers: (1) the problem — a startup founder spends hours finding the right
  company, right person, right message; (2) what ARIA does — enter who you sell to, ARIA finds
  companies with the right funding stage and buying signals, finds the right person, writes and sends
  the outreach; (3) the trust moment — every recommendation shows the evidence and what would change
  it; (4) one line on the outcome. No jargon without a gloss. Folds in or supersedes
  `docs/60-second-story.md`.
- Must not: Claim fully autonomous sending without human approval; misstate what is live
- Verification: Word count ≤135; delivered in ≤90 seconds at natural pace; approved by Abdullah
- Priority: Required
- Status: approved

---

### AC-190: One real approved send reaches test inbox
- Seller case: ARIA selling to Series A–E startups
- Scenario: Discovery from AC-187 run; top-ranked company selected; draft generated to
  Founder/Head of Sales; `Dispatch_Claim__c` set by Abdullah in `aria-dev`;
  recipient = `muhammadbadullahdulli1234@gmail.com`
- Action: Abdullah approves draft in aria-web; Mule dispatches via Gmail
  (`gmail.senderEmail = muhammadabdullahdulli1234@gmail.com`)
- Expected: Email arrives at `muhammadbadullahdulli1234@gmail.com` within 5 minutes;
  `ARIA_Outreach__c.Status__c = Delivered`; `Provider_Message_Id__c` and `Thread_Id__c` populated;
  second dispatch attempt with same `Draft_Hash__c` rejected by `ARIAOutreachGuard` trigger
- Must not: Dispatch without `Dispatch_Claim__c` set; send to any address not in
  `outreach.testInboxes`; send more than once per draft hash
- Verification: Check Gmail inbox manually; inspect `ARIA_Outreach__c` in `aria-dev`; re-trigger
  dispatch and confirm no second email arrives
- Priority: Required
- Status: approved

**Risk table (AC-190 — live email send):**

| Risk | Mitigation |
|---|---|
| Duplicate send | `Draft_Hash__c` + `Dispatch_Claim__c` + `ARIAOutreachGuard` at `outreach-lifecycle.xml:337` |
| Wrong recipient | Allowlist enforced at save (`outreach-lifecycle.xml:63`) and dispatch (`:337`) |
| SF write fails after Gmail accepts | `Status=Unknown` reconciliation from Phase 4 |
| Gmail token expired | `gmail.accessToken` in Runtime Manager — verify before demo |
| No Series A–E companies returned | Apollo funding verification live and keyed — test discovery before demo day |
