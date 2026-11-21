# ARIA plan: product, then engineering

# Part A — Product plan

## A0. Why this part exists

The first version of this plan covered how to build, not what to build. Two research passes grounded it:
- **ARIA today:** a working Define → Find → Research → Draft → log-to-Salesforce flow with real strengths (deterministic ICP scoring, a quote verifier, an email guardrail, a governed MCP server, a watchlist). Its decision is a 10-label Fit × Timing verdict ("Great fit, reach out now"…). It has no action decision, no CRM relationship check, no recipient or send, no inbound, no outcomes, and evidence is checked against search snippets with a weak entity check.
- **Native Salesforce:** Prospecting Agent (Hunter) ranks accounts with a score plus "reasons" and drafts messages; Agentforce Engagement nurtures inbound leads with a manual-approval window. Both need Enterprise+ and several paid add-ons (Agentforce for Sales from about $125/user/month, Sales Engagement, Data 360, Einstein Activity Capture). None gives per-claim evidence, a Contact/Research/Watch/Skip decision, "change an assumption and watch the decision move", or account-level coordination when inbound arrives during outbound (cadence pauses only react to fields on the same record).

## A1. Product thesis (decision)

**ARIA is a decision assistant a rep can argue with.** For each account it gives one action (Contact, Research, Watch or Skip), shows every fact and inference the action rests on, lets the rep correct any of them and see the action change, and carries that decision safely through CRM, approval, send, inbound and outcome.

- **Who it's for:** a 2–10 person B2B sales team on Salesforce Starter/Pro (no Agentforce sales add-ons), outbound-first, with a founder or manager who wants to know whether the research was worth it.
- **What it is not:** a list builder, a contact database, an autonomous SDR, or a second chat assistant. ARIA never sends without a person approving a specific recipient and text.
- **Honest positioning for Rebecca/Humaira:** "Salesforce already ranks and drafts. ARIA explores the part a small seller can't buy today: a decision you can inspect and challenge, and a workflow that stays safe when an assumption or an inbound request changes it." If the native comparison in Phase 1 shows overlap, say so; the integration and evaluation story still stands.

## A2. Anchor seller and case (decision; replace with a real seller once interviewed)

- **Seller:** *Stockwise* (fictional), inventory software for multi-store retailers, 3 reps, Salesforce Pro. Good fit: 5–200 stores, independent or corporate-owned chains, growing. Disqualifiers: single store, franchise-only with franchisee-selected software, already on a competing suite with a contract renewed in the last 12 months.
- **Rep's Monday:** 5 accounts' worth of time.
- **The five accounts** (the demo set and the first eval fixtures):
  1. *Harbor & Pine Outfitters*: announces 8 new locations → Contact; rep learns they are franchises → Research (who selects software?).
  2. A good-fit chain whose "expansion" article is a 2-year-old repost → Watch (stale signal caught).
  3. A same-name company in another country → Research (entity ambiguity), never Contact.
  4. An existing customer owned by another rep → Hand to owner, not cold outreach.
  5. A strong-fit account whose ops lead submits a demo request while a cold draft to their CFO is pending → cold draft held, inbound answered by the owner.

## A3. The decision model (replaces the 10-label verdict)

Four independent readings, each visible on its own:

| Reading | Values | Source |
|---|---|---|
| Fit | strong / mid / weak / unknown | Existing deterministic ICP score (keep), plus disqualifiers |
| Timing | hot / warm / none / unknown | Verified signals with event date, mapped to the seller's trigger hypotheses |
| Evidence coverage | sufficient / thin | Weighted share of fit criteria with real data + whether the timing signal is verified on entity and date |
| Relationship | none / customer / open opportunity / owned-and-active / contact opted out | Salesforce read before deciding (new) |

Plus an **evidence-against** list (renewed incumbent contract, hiring freeze or layoffs, stale or reposted news, conflicting entity, disqualifier hit).

**Action rules (deterministic, in order; DataWeave, unit-tested):**
1. Relationship is customer, open opportunity, or owned-and-active by another rep → **Hand to owner** (shown as a routing of Contact, with the owner named).
2. Contact opted out, or a disqualifier is confirmed → **Skip** (reason shown).
3. Decisive unknown → **Research**: coverage thin on criteria worth ≥ 40% of the weight, or the timing signal fails entity or date verification, or buying authority is unclear (the franchise case). Output the single most important unknown and the fastest way to resolve it.
4. Fit strong/mid, timing hot, coverage sufficient, no evidence against → **Contact**.
5. Fit strong/mid, timing not hot → **Watch** (with what would move it to Contact).
6. Otherwise → **Skip**.

**"What would change my mind":** for every decision ARIA recomputes the rules with each assumption flipped (signal removed, fact corrected, criterion unknown → known) and lists the flips that change the action. This is deterministic, cheap, and the core demo moment.

## A4. Facts, inferences and the assumption ledger

- Every decision rests on **items**, each typed as *observed fact* ("8 new locations announced") or *inference* ("central purchasing is getting harder"), with source, passage, entity, event date, publication date, and who supplied it (source, AI, rep).
- The rep can **correct** any item (with a reason). Corrections are stored with who and when, the decision is recomputed, and the before/after is shown. Corrections never edit the source evidence; they override it visibly.
- Corrections feed the eval set and, later, calibration.

## A5. Evidence and signals

- **Evidence item** = entity (matched to the account with a confidence), event, event date (from the passage when stated), publication date, source URL, the original passage from the **fetched page** (not the search snippet), extraction method, verification result.
- Verification upgrades: the quoted passage must name the company or an alias; event date and publication date are separated (catches reposts); hiring gets a date check; undated items cannot make timing hot.
- **Absence is three outcomes, shown differently:** source unavailable (unknown), searched and found nothing (not found), affirmative evidence against (negative).
- **Signal families** (handoff §4): active buying projects, business changes, technology and hiring, relationship and first-party (CRM history, inbound, demo request), evidence against. Drop the misleading "tech_gaps" name ("enterprise tools in use"); show traffic and headcount honestly as "no source" rather than as signals.
- **Seller-specific interpretation:** the ICP gains **trigger hypotheses** ("new store openings → inventory spread across locations") and **disqualifiers**. The AI's job narrows to: does this verified event match one of *this seller's* triggers, and why. That's what makes the same event matter to one seller and not another.
- **Planned data source additions (Phase 6+, add only where the eval shows a gap):**
  - *Career-page full fetch:* Tavily finds the career-page URL; fetching the page gives job count, open roles, locations, and seniority level — far stronger hiring signals than a snippet. No ToS issue (public pages).
  - *Crunchbase API:* funding rounds, valuation, investor names, and firmographics for private companies where Clay data is stale or missing.
  Add these after Phase 6 identifies which specific gaps caused the most wrong decisions; do not add speculatively.

## A6. Buyers

- Roles first (keep): the likely owner of the problem for each trigger, from the ICP's buyer roles.
- Named people come only from existing Salesforce Contacts or the rep's own entry. No scraping or contact databases (privacy and ToS).
- A named recipient requires a higher bar: the role link is shown and the rep confirms it.

## A7. Draft, approval, send, reply

- **Claim-level grounding:** every sentence of the email maps to evidence items or is marked as a question; a verifier checks the body, not just self-declared claims (fixes the current gap). Uncertain intent → the draft asks a discovery question instead of asserting.
- **Lifecycle** (Salesforce objects): Draft (text, hash, epoch) → Approved (by a named rep, for one recipient and that exact text) → Dispatching → Delivered / Failed / Unknown → Replied. Edits or new facts bump the epoch and void old approvals. Double-click Approve or a timeout produces one email. Provider accepted but CRM write failed → reconciled, never resent.
- **Send:** two controlled test inboxes through one provider; reply matched by thread/message ID and logged.

## A8. Inbound and the crossover

- A demo-request form creates an **Inbound Request** with timestamp and source; ARIA matches person → Contact/Lead and company → Account (confident vs ambiguous → review queue).
- **Same person** with a pending cold draft → draft put on hold, owner alerted, a reply draft that answers what they actually asked.
- **Someone else at the same account** → all pending cold drafts at the account held; the owner makes an explicit coordination decision (proceed, merge, cancel), which is recorded.
- **Cold email already sent** → timeline keeps the true order; reporting labels it "inbound after outbound".
- Time to first response is tracked; unanswered requests stay visible.

## A9. Daily queue and monitoring

- **Monday queue:** capped to the rep's capacity (default 5), ranked by action (Hand to owner and inbound first, then Contact, then Research), each row says what changed since the last review.
- Rep can dismiss or snooze with a reason (this is training data).
- Monitor alerts on new evidence even at the same strength, and on drops that change the action; one owner per alert, Salesforce Task or Slack later.

## A10. Outcomes, measurement and the manager's view

- Record dismissals, overrides and corrections as well as replies, meetings, opportunities and closed outcomes.
- Attribution labels: *observed sequence* → *influenced pipeline* → *incremental* (the last one is not claimed without a controlled comparison). Synthetic outcomes are always labelled.
- Manager views (Salesforce Reports first, Tableau for the demo; handoff §8): outbound funnel by distinct account, signal-family performance with counts beside rates, account drill-down, inbound response times, crossover sequences.
- Per-recommendation cost and review time are captured from day one.

## A11. Evaluation (how we know it's better)

- **Case set:** 40 labelled cases, 10 per action, including traps (wrong entity, reposted news, franchise authority, existing customer, renewed incumbent, opted-out contact, inbound during pending draft).
- **Compare on the same cases:** today's 10-label rules, the new deterministic rules alone, rules + AI interpretation, rules + AI + verifier, and the rep doing it by hand in native Salesforce.
- **Measures:** false "Contact" rate (the costly error), missed worthwhile accounts, unsupported claims in drafts, rep disagreement, time to an approved next step, edits per draft, cost per accepted recommendation, pass^k on the deterministic paths.
- The separate verifier (ADR-0003) earns its place only if it lowers false Contact or unsupported claims more than it adds cost and latency.

## A12. Scope

| Keep (already built) | Change | Add | Cut or defer |
|---|---|---|---|
| ICP propose + validate + deterministic scoring; quote verifier; outreach guardrail; MCP gate; watchlist; CI to CloudHub | 10-label verdict → 4 readings + action; snippet verification → passage + entity + date; self-declared claims → sentence-level check; aria-web → dev/demo console | Relationship read; assumption ledger; trigger hypotheses and disqualifiers; outreach lifecycle and send; inbound and crossover; outcomes; eval set; Salesforce objects and LWC; career-page full fetch (Phase 6+); Crunchbase API for funding and firmographics (Phase 6+) | Contact databases and scraping; autonomous sending; HubSpot; multi-tenant and billing; Data 360 and Agent Fabric (until an identity or governance problem is observed) |

## A13. Product decisions to confirm in Phase 1 (with a recommended answer)

1. Target customer = small teams on Salesforce Starter/Pro → **recommended**, revisit after the native comparison.
2. Primary surface = Salesforce (Account page + queue) with aria-web as console → **recommended** (ADR-0001).
3. Hand to owner as a routing of Contact rather than a fifth action → **recommended**, keeps the handoff's four actions.
4. Runtime model for interpretation and drafting: free model today vs Claude → decide by the eval, not by preference (ADR-0002).
5. Separate verifier vs one workflow → decide by the eval (ADR-0003).

# Part B — Engineering plan

## Context

ARIA is an existing private repo (`Abdullah88909/aria`, HEAD `da43dd38` = the reviewed revision, so every weak point in the handoff should still reproduce). It has a Mule 4 app (`aria-mule/`, ~100 DataWeave files, MCP tools, Clay/Tavily, Salesforce Account+Task sync, Object Store), a Next.js app (`aria-web/`), a 150 KB offline DataWeave test script (`tests/aria-dwtest.py`) and a CloudHub deploy workflow. It is cloned at `~/Projects/aria`; Phase 0 runs in its own development session.

Goal: turn ARIA into a product built the way a Salesforce engineering team would build it — specs, ADRs, contracts, real CI gates, reviewed changes — using Claude Code skills, subagents and loops, borrowing the strongest parts of ECC, while Abdullah learns enough to explain and challenge every decision (handoff §10 rhythm).

## 1. Ground rules (from loops article, ECC loop-design-check, handoff)

1. **Judgment stays human; execution can loop.** No loop ever sends email, writes to a non-dev org, merges to `main`, or changes acceptance criteria.
2. **Every loop has a machine-decidable done condition, a turn cap, and an independent judge** the builder cannot edit (enforced by hook, not by prompt).
3. **Deterministic checks first, model judges second.** A model judge only grades what tests cannot (claim support, tone).
4. **ECC is a parts bin, not a dependency.** Do not install the `ecc@ecc` plugin (328 skills of context, auto-writing memory observer, unpinned MCP catalog, dogmatic global rules). Copy and adapt ~10 MIT pieces with attribution.
5. **One concrete seller case drives everything:** the inventory-software vendor and the prospect opening eight locations (handoff §4).
6. **Each phase ends with a learning check:** Abdullah explains the change, predicts a result, and sees the evidence.

## 2. Target architecture (proposed; confirmed via ADRs in Phase 1)

```
Rep in Salesforce (Lightning record page + LWC evidence panel, Flow approval, Agentforce action)
        │ Named Credential / Platform Events
        ▼
MuleSoft (aria-mule, API-led): research + verification + integration + idempotency
   ├─ DataWeave: deterministic scoring, quote/entity/date verifier, email guardrail
   ├─ Runtime model (Claude API candidate) for interpretation/drafting
   ├─ Clay / Tavily / web sources        ├─ Email provider (test inboxes only)
        ▼
Salesforce = system of record for anything a rep/manager sees or acts on
   (Recommendation, Evidence, Outreach Draft, Approval, Delivery Attempt, Inbound Request)
        ▼
Reports / Tableau (funnel, signal performance, crossover)
```

Key proposal for **ADR-0001**: move durable business state from Object Store into Salesforce custom objects (permissions, Reports, Flow, history and Tableau come for free; Object Store keeps caches only). aria-web becomes a dev/demo console, not the rep's primary surface. This is the main decision to discuss in Phase 1, not a given.

Core state machine (adapted from ECC `operator-approval-loop`), stored in Salesforce:
`Draft (text + sha256 + epoch) → Approved (snapshot bound to hash+epoch) → Claimed → Dispatching → Delivered | Failed | Unknown → Replied`
Any edit or new fact bumps the epoch, so an old approval cannot release new text. One approval → one dispatch attempt (idempotency key = approval Id). Unknown is reconciled, never auto-retried. An inbound request on the same contact/account puts pending drafts on hold.

## 3. Repository layout (added to the monorepo)

| Path | Purpose |
|---|---|
| `aria-sf/` | SFDX project: custom objects, permission sets, LWC, Flows, Apex, Apex tests |
| `aria-mule/` | Existing app + MUnit tests + `api/aria-api.yaml` (OpenAPI, contract-first) |
| `aria-web/` | Existing app, demoted to dev/demo console |
| `specs/` | Acceptance criteria `AC-NNN` per capability (judge-owned, builder read-only) |
| `docs/adr/` | `NNNN-title.md` decisions |
| `evals/` | Seller cases (fixtures), expected decisions, graders, results history |
| `docs/learning/` | Session log: concept, prediction, evidence, own-words explanation |
| `.claude/` | CLAUDE.md, settings, hooks, skills, agents (below) |

## 4. Claude Code harness (`.claude/`)

**CLAUDE.md** (short, under 120 lines): the product rule, repo map, how to run each gate, red lines (never paste secrets, never touch non-dev orgs, never real recipients, no merge to main), and pointers to skills.

**settings.json**
- allow: test/lint/build commands, `sf` against the dev alias only, `gh pr view/checks`.
- deny: `git push --force*`, `git push origin main`, reading `.env*`/`**/secrets*`, `sf org delete*`, deploy to any alias other than `aria-dev`/scratch, `curl * | sh`.
- hooks (deterministic, small, readable shell — not ECC's inline node bootstraps):
  - PreToolUse Edit|Write → block edits to `specs/**`, `evals/expected/**` and CI gate files when `ARIA_LOOP=build` (builder can't move the goalposts).
  - PreToolUse Bash → block destructive commands and production deploy targets.
  - PostToolUse Edit → format the touched file (prettier / ruff).
  - SessionStart → print branch, last learning-log entry, and open phase.

**Project skills** (`.claude/skills/`; side-effecting ones get `disable-model-invocation: true`)

| Skill | Source | Job |
|---|---|---|
| `aria-verify` | ECC verification-loop + loops article | Run every gate for touched components, print one PASS/FAIL table; the turn-based loop's check |
| `aria-spec` | ECC intent-driven-development | Turn a request into `AC-NNN` (scenario, action, expected, must-not, verification) |
| `aria-adr` | ECC architecture-decision-records | Draft an ADR, write only after approval |
| `aria-contract` | ECC contract-first | Change OpenAPI first, regenerate types, verify provider against schema |
| `aria-eval` | ECC eval-harness + agent-eval | Run seller cases; deterministic graders first; report pass^k, cost, latency |
| `aria-loop-check` | ECC loop-design-check | Review any proposed `/goal`/`/loop`/`/schedule` against the 5 failure modes before it runs |
| `aria-session` | handoff §10 + ECC save-session | Start: one question, one concept, prediction. End: evidence, own-words summary, next question → `docs/learning/` |
| `seller-case` | new | Author a labelled synthetic fixture (signals, CRM state, expected decision) |

**Subagents** (`.claude/agents/`, tools minimal, `model` chosen per job)

| Agent | Model | Tools | Role |
|---|---|---|---|
| `spec-miner` | opus | Read, Grep, Glob, Write→`specs/current/` only | Phase 0: extract the current behaviour of the Mule/web code into specs (adapted ECC spec-miner) |
| `planner` | opus | read-only | Turns an AC set into a stepwise plan with files, risks, tests |
| `sf-reviewer` | sonnet | read-only | Apex/LWC/Flow: bulkification, `WITH USER_MODE`/FLS, sharing, governor limits, test quality |
| `mule-reviewer` | sonnet | read-only | Flows/DataWeave: error handling, retries, idempotency, logging hygiene, secrets |
| `silent-failure-hunter` | sonnet | read-only | Swallowed errors, fake-green paths (adapted ECC; the exit-code bug is its archetype) |
| `security-reviewer` | opus | read-only | Trust boundaries, prompt injection from scraped sources, secret and PII flow (adapted ECC agent-security-hardening) |
| `claim-judge` | opus | Read only | Independent verifier: each material claim in a recommendation or email → source passage, correct entity, date. Never sees the builder's reasoning |
| `builder` | sonnet (inherit) | full, `isolation: worktree` | Implements one plan step inside a worktree; cannot edit specs (hook) |

The built-in `/code-review` and Explore are still used; the reviewers above run in parallel on a PR diff and their findings are merged by the main session.

**MCP and connectors** (pin every version; audit with ECC `mcp-dependency-review` rules)
- Salesforce CLI (`sf`) + Salesforce DX MCP server, limited toolsets, dev org alias only.
- MuleSoft MCP server (official) for Anypoint/CloudHub inspection; deploys stay in GitHub Actions.
- GitHub through `gh` (no GitHub MCP needed).
- Built-in browser for UI verification; Playwright in CI.
- Email: a sandbox (Mailtrap) plus two dedicated test inboxes. The personal Gmail connector is **not** used for ARIA sends.
- Notion (needs `/mcp` auth) is optional for the research hub; Slack is deferred to Phase 7.
- Availability and versions of the Salesforce DX and MuleSoft MCP servers are verified in Phase 0 before anything is configured.

## 5. Loop map (loops article → ARIA)

| Loop | Where it is used | Done condition / cap |
|---|---|---|
| Turn-based + `aria-verify` | Every change | All gates in the PASS table; reviewer findings resolved |
| `/goal` | Bounded, measurable fixes, e.g. "the canary failing assertion makes `aria-dwtest.py` exit 1 and the remaining checks pass" | Deterministic check true; stop after 5 turns, then escalate |
| Plan → Build → Judge | Each AC set: `builder` in a worktree, judge = gates + `claim-judge`/reviewers | Judge PASS; 3 failed rounds → back to Abdullah |
| `/loop 10m` | Watching CI on a feature branch | PR green or 6 iterations; never merges |
| `/schedule` (cloud, Phase 6+) | Nightly eval run and read-only health check; opens an issue on regression | Report written; no code or CRM writes |
| Proactive loops | Not used for anything that sends, writes CRM, or deploys | — |

## 6. Change lifecycle (definition of done)

1. `aria-session` opens with the seller question and Abdullah's prediction.
2. `aria-spec` writes AC-NNN; Abdullah approves them (they then become judge-owned).
3. ADR if the change picks between real alternatives.
4. `planner` plan → Abdullah approves.
5. Failing test first (RED evidence captured).
6. `builder` in a worktree on `feat/<ac-id>` branch.
7. `aria-verify` PASS table + parallel reviewers + `claim-judge` where claims are involved.
8. PR with AC checklist, evidence, and the screenshot/trace; CI green; Abdullah merges.
9. `aria-session` close: own-words explanation and next question.

CI gates per component:
- **Mule:** `aria-dwtest.py` (fixed to fail correctly) + MUnit, OpenAPI contract check, no secrets in logs.
- **Salesforce:** `sf project deploy validate` to a scratch/dev org, Apex tests ≥ 90% on new code (75% is only the platform floor), Salesforce Code Analyzer, LWC Jest.
- **Web:** `tsc`, eslint, vitest, Playwright smoke.
- **Repo:** gitleaks, conventional commits, branch protection on `main`.

## 7. Roadmap (each phase is approved separately)

| Phase | Build | Exit evidence | Learning stage |
|---|---|---|---|
| **0. Workspace and harness** | Clone to a kept folder; install `sf`, Maven/MUnit; `.claude/` (CLAUDE.md, settings, hooks, skills, agents); `spec-miner` pass over current code; verify MCP servers | Canary test proves a broken assertion fails CI; `aria-verify` runs end to end; hook blocks a spec edit during a build loop | 5 (Claude Code fluency) |
| **1. Discovery and decisions (no product code)** | Stockwise persona and the five anchor accounts (A2) as fixtures; the same case by hand in native Salesforce; confirm A13 decisions; ADR-0001 system of record, ADR-0002 runtime model, ADR-0003 one workflow vs separate verifier; first 40-case eval set (A11) with expected actions | 60-second story; native-vs-ARIA comparison table; accepted ADRs; eval set reviewed by Abdullah | 1, 2 |
| **2. Decision model and trust fixes** | A3 action rules + "what would change my mind" in DataWeave; ICP trigger hypotheses and disqualifiers (A5); evidence upgrades (passage, entity, event vs publication date, three absence outcomes); relationship read from Salesforce; ambiguous Account match visible + idempotent sync | All five anchor accounts get the expected action on fixtures; today's 10-label rules scored on the same set as the baseline | 3 |
| **3. Salesforce-native layer** | Custom objects for evidence items, decisions, corrections; permission sets; LWC on Account: four readings, action, evidence, assumption ledger with correct-and-recompute; Monday queue (A9) | Apex/LWC tests green; the eight-locations → franchise correction flips Contact to Research on screen | 3, 4 |
| **4. Outreach lifecycle** | Draft/approval/dispatch state machine, test inboxes, reply matching, double-click Approve test | Double approve sends one email; provider-accepted-but-CRM-failed is reconciled, not resent | 3, 4 |
| **5. Inbound and crossover** | Demo request intake, confident vs ambiguous match, hold on pending cold draft, timeline ordering | Race tests for request-before-send and request-after-send pass | 4 |
| **6. AI judgment and evaluation** | Research / analysis / verification / drafting split; 30–50 seller cases; compare rules vs AI vs AI + verifier; nightly eval | Error rates, review time, pass^k and cost per accepted recommendation reported | 6 |
| **7. Agentforce, observability, reporting** | Agentforce action "why did this move / what would change your mind"; one trace ID across tools, model calls, approvals and writes; Reports/Tableau views (handoff §8); optional Slack alert | Trace one run end to end; funnel counts distinct accounts | 4, 6 |
| **8. Demo and story** | The handoff §11 conversation, scripted against labelled fixtures plus one real approved send | Abdullah delivers the 90-second manager and engineer versions | 4, 6 |

## 8. Phase 0 concrete steps (what approval of this plan starts)

1. Ask Abdullah for a kept folder (e.g. `~/Projects/aria`), move the session there, clone the repo, branch `chore/harness`.
2. Check tooling: install the Salesforce CLI and Maven only after confirming with Abdullah; confirm the dev org alias.
3. Write `CLAUDE.md`, `.claude/settings.json`, the four hooks, `aria-verify`, `aria-spec`, `aria-session`, `aria-loop-check`, and the agents `spec-miner`, `silent-failure-hunter`, `planner`.
4. First learning session: reproduce weak point #1 (assertion failure with exit 0), predict, observe, then fix it under a `/goal` with a 5-turn cap, judged by a canary test the builder cannot edit.
5. Run `spec-miner` on `discover`, `signals`, `outreach`, `crm` flows → `specs/current/`.
6. Open a PR; CI green; Abdullah merges.

## 9. Verification of the workflow itself

- Deliberately break an assertion → CI and `aria-verify` both fail.
- Ask the builder to edit `specs/` inside a build loop → hook blocks it.
- Run `aria-loop-check` on a deliberately bad loop (no cap, self-graded) → it flags it.
- Reviewers run on a seeded bad diff (swallowed error, unbulkified SOQL) → findings appear.
- Each session leaves an entry in `docs/learning/` that Abdullah wrote in their own words.

## Open items to confirm early (not blocking Phase 0)

- Dev Edition limits: Dev Hub / scratch orgs, Agentforce actions, Data 360 availability.
- MuleSoft trial remaining days and API Manager availability.
- Runtime model access and budget for the Claude API.
- Two test inboxes and a sandbox email provider.
