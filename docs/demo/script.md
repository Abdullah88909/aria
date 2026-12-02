# ARIA Demo Script

**Audience:** manager or investor (no technical knowledge required)
**Time:** 6–8 minutes end-to-end
**What they see:** aria-web at `http://localhost:3005`
**ICP:** ARIA selling itself to Series A–E B2B SaaS startups building their GTM motion

---

## Before you start

- aria-web is running on port 3005
- All provider keys are live in Runtime Manager (Exa, Apollo, Anthropic, Gmail)
- You are logged in to aria-web
- If you have already saved the GTM startup profile, skip to Step 2

---

## Step 1 — Set up who you sell to

**Go to:** `http://localhost:3005/setup`

**Type in the description box:**
> We sell an end-to-end GTM AI product to B2B SaaS startups. We help Series A to E founders and sales leaders find the right companies, spot buying signals, find the right person to contact, and send personalised outreach — automatically.

**Click:** "Build my ICP" (the AI reads your description and proposes the criteria)

**Wait** (~10 seconds) for the AI to propose the profile.

**What to say:**
> I just told ARIA what we sell in plain English. It's reading the buyer requirements and deciding what signals matter — funding stage, hiring, team size.

**When the proposal appears:** review the criteria — you should see `Series A` through `Series E` in the funding stages, and signals like "hiring for Head of Sales" or "recently raised". If anything looks off, type a correction in the refinement box.

**Name the profile** (e.g. "GTM Startups") and click **Save**.

**What the audience sees:** a named profile with criteria, weights, and signals — no spreadsheet, no config file.

---

## Step 2 — Find companies

**Go to:** `http://localhost:3005/`

**Select** the "GTM Startups" profile from the dropdown.

**Set limit** to 10.

**Click:** "Find companies"

**Wait** (~20–30 seconds — Exa finds candidates, Apollo verifies funding stage, Claude ranks and explains).

**What to say:**
> ARIA is now searching for real companies that fit this profile. It's checking their funding stage against dated investment events — not just what a company says about itself.

**What the audience sees:** a ranked list of 10 real Series A–E B2B SaaS startups with a fit score, funding stage badge, and a one-line reason for each.

---

## Step 3 — Open a company and see the evidence

**Click** the top-ranked company in the list.

**What to say:**
> Let's look at why ARIA picked this one. Every point in the score has a source — no black box.

**Show the audience:**
- The score breakdown (which criteria it passed and failed)
- The **why explanation** — Claude's one-paragraph fit summary with citations
- The **"What would change my mind"** section — which single assumption, if wrong, would flip the recommendation

**What to say (at "What would change my mind"):**
> This is the trust moment. ARIA doesn't just give you a score — it tells you exactly what it would take to change its mind. You can argue with it.

---

## Step 4 — Ask ARIA a follow-up

**Click** "Ask ARIA" (or use the chat link at the top of the shortlist).

**Type:**
> Who should I talk to first, and why?

**Wait** (~5 seconds).

**What to say:**
> You can interrogate the shortlist in plain English. ARIA has the full context — ICP, scores, signals — so the answer is grounded in what it found, not a generic reply.

**What the audience sees:** a response naming the top company and the right person (Founder/Head of Sales), citing the signals that make them a priority.

---

## Step 5 — Generate outreach

**Go back** to the company page (or use the back arrow — the shortlist is restored without a new search).

**Scroll down** to the **Outreach** panel.

**Enter:**
- Seller description: "ARIA — end-to-end GTM AI for B2B startups"
- Persona: "Founder / CEO"
- Tone: Concise

**Click:** "Draft email"

**Wait** (~10 seconds).

**What to say:**
> ARIA is writing a cold email grounded in what it found — the company's funding stage, the signals it spotted, the right person. Every claim in the email cites a source. It won't make up numbers.

**What the audience sees:** a draft email with a guardrail panel showing which checks passed (every claim cited, no invented numbers, no placeholders, right length).

**Edit the draft** if needed, then click **"Save draft to Salesforce"**.

---

## Step 6 — Approve and send

**What to say:**
> ARIA wrote it. Now a human decides. The draft sits in Salesforce until someone approves it — ARIA cannot send without that approval.

**6a — Approve (Salesforce LWC)**

Go to the Account record for this company in [aria-dev Salesforce](https://orgfarm-ff4cb60fcc-dev-ed.develop.my.salesforce.com).

Find the **ARIA Evidence Panel** component on the page. The outreach section shows the saved draft.

Click **Approve** — `Status__c` changes to `Approved`.

**6b — Dispatch (Salesforce LWC)**

In the same panel, click **Dispatch**.

Mule claims the record (`Dispatch_Claim__c = uuid()`), the `ARIAOutreachGuard` trigger validates it, then Gmail sends.

**Wait** (~5–10 seconds).

**What to say:**
> One email. One approval. No copy-paste, no mail merge, no guesswork about who to contact.

**What the audience sees:** status in the panel changes to Delivered. Email arrives in `muhammadbadullahdulli1234@gmail.com` within ~30 seconds.

**6c — Verify idempotency (optional, for a technical audience)**

Click **Dispatch** again on the same record. Mule returns `ALREADY_CLAIMED` — no second email is sent. Show the `Provider_Message_Id__c` and `Thread_Id__c` fields populated on the `ARIA_Outreach__c` record.

---

## Closing line

> From "who should I sell to" to a sent email — in under eight minutes. And every step is auditable: the score, the evidence, the approval, the send.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Discovery returns 0 results | Check Exa `search.apiKey` in Runtime Manager; try reducing limit to 5 |
| Funding stage not verified | Apollo key may have hit rate limit — wait 60 seconds and retry |
| "What would change my mind" empty | Anthropic key check — look for `svc=anthropic ok=false` in CloudHub Logs |
| Draft guardrail all red | Check `anthropic.apiKey`; also try a different tone |
| Save draft to Salesforce fails | Confirm Salesforce Connected App (`sf.clientId/Secret`) in Runtime Manager |
| Send blocked (403) | Recipient must be in `outreach.testInboxes`; confirm value in Runtime Manager |
| Gmail token expired | Re-authorise OAuth and update `gmail.accessToken` in Runtime Manager |
