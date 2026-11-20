# Native Salesforce vs ARIA — comparison table

> Phase 1 artefact. Reviewed 2026-11-20.
> Target customer: 2–10 person B2B sales team on Salesforce **Starter or Pro**,
> outbound-first, no Agentforce sales add-ons.

---

## The honest framing

Salesforce already ranks accounts and drafts messages — if you pay for Enterprise+ plus
Agentforce for Sales (~$125/user/month add-on). On Starter/Pro, the target customer has
none of that. ARIA's wedge is not "better than Agentforce". It is "the part a small seller
cannot buy at all today: a decision you can inspect and challenge, and a workflow that stays
safe when an assumption or an inbound request changes it."

---

## Capability comparison

| Capability | Native Salesforce Starter/Pro | Native Salesforce Enterprise+ with Agentforce for Sales (~$125/user/month add-on) | ARIA (on top of Starter/Pro) |
|---|---|---|---|
| **Account scoring / ranking** | Not available | AI score + reasons via Prospecting Agent (Hunter) | Four separate readings: Fit, Timing, Evidence coverage, Relationship — each visible and arguable |
| **One clear action per account** | Not available | Not available (score + rank, no explicit action) | Contact / Research / Watch / Skip / Hand to owner |
| **Why this action** | Not available | Score reasons shown; no claim-level evidence | Every fact cited: source URL, passage, entity, event date, who supplied it |
| **Change an assumption, see the action move** | Not available | Not available | Yes — deterministic re-run on every flip; this is the core demo moment |
| **Entity verification** (is this the right company?) | Not available | Not available | Passage must name the company or an alias; event date and publication date separated; same-name entity flagged for Research |
| **Stale or reposted signal detection** | Not available | Not available | Event date vs publication date checked; undated signals cannot make timing hot |
| **Counterevidence surfaced** (renewed contract, franchise flag, hiring freeze) | Not available | Not available | Evidence-against list shown alongside the action |
| **Relationship check** (existing customer, another rep's account, opted-out contact) | Manual — rep checks Salesforce themselves | Manual | Automatic Salesforce read before the action is computed; routes to owner by name |
| **Inbound during active outbound** (demo request arrives while cold draft is pending) | No coordination; rep notices by chance | No coordination | Pending cold draft held automatically; owner alerted; inbound answered first |
| **Human approval before any send** | Available (manual) | Approval window in Agentforce Engagement | Yes — approval bound to exact recipient and exact text; any edit voids it |
| **Outreach draft grounded in evidence** | Not available | Drafted by AI; no claim-level check | Every sentence maps to an evidence item or is marked as a question; a verifier checks the body |
| **Works on Starter/Pro without add-ons** | Yes (basic features) | No — requires Enterprise+ and multiple paid add-ons | Yes |
| **Cost for a 3-rep team (beyond Salesforce base)** | $0 | ~$375/month in add-ons alone (before the Enterprise+ uplift) | ~$30–50/month (Claude API + Clay + Tavily) |

---

## Where Salesforce wins

- **Agentforce is deeply native.** It lives on the Account page, in Flows, in Slack. ARIA
  adds a web workbench and a Mule layer — more moving parts.
- **If you already have Enterprise+**, Prospecting Agent covers the ranking and drafting jobs
  adequately for many teams. ARIA's value there narrows to: the arguable decision, entity
  and date verification, counterevidence, and inbound coordination.
- **Relationship data lives in Salesforce.** ARIA reads it; it does not own it.

## Where ARIA wins (on Starter/Pro)

- The whole capability column above is simply not available to a Starter/Pro team without
  ARIA, at any price.
- "Change an assumption and watch the decision move" is not a feature Agentforce offers
  at any tier today.
- ARIA never sends without explicit per-recipient, per-text approval. Agentforce Engagement's
  approval window is time-boxed; a rep who misses the window does not catch the send.

## What Phase 1 leaves open

- **If a prospect already has Enterprise+**, the comparison narrows. Run the same five
  Stockwise accounts through native Prospecting Agent (if accessible) and record the
  output side by side. This is the founder-session test for item 2.
- **Agentforce roadmap.** Salesforce is building fast. Features marked "not available"
  above reflect the product as of November 2026; re-check at Phase 6.
