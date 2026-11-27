# ARIA phase runbook

How to move from one phase to the next. One phase = one branch = one PR = one fresh Claude Code chat.
Abdullah approves acceptance criteria and merges every PR. No loop does either.

## Status

| Phase | Name | Status | Branch | PR |
|---|---|---|---|---|
| 0 | Workspace and harness | Merged | `chore/harness` | #1 |
| 0b | Harness completion (skills, agents, models, handoff, Codex mirror) | Committed, not merged | `chore/harness-2` | — |
| 1 | Discovery and decisions (no product code) | Merged | `docs/phase-1-discovery` | #5, #13 |
| 2 | Decision model and trust fixes | Merged | `docs/phase-2-decision-model` | #7, #8, #9, #10, #11 |
| 3 | Salesforce-native layer | Merged | `feat/phase-3-salesforce` | #12, #14 |
| 3b | Route field + Monday queue (Phase 3 gaps) | Merged | `feat/phase-3b-route-and-queue` | #23 |
| 3c | Action override UI (Phase 3 gap) | Merged | `feat/phase-3c-action-override` | #25 |
| 4 | Outreach lifecycle | Merged | `feat/phase-4-outreach` | #15, #16, #17, #18, #19, #20 |
| 5 | Inbound and crossover | Merged | `feat/phase-5-inbound` | #22, #24 |
| 6 | AI judgment and evaluation | Merged | `feat/phase-6-eval` | #27 |
| 7 | Agentforce, observability, reporting | Merged | `feat/phase-7-observability` | #28 |
| 7b | Live verification and provider swap (Tavily to Exa) | Planned, after 0b | `feat/phase-7b-live` | — |
| 8 | Demo and story | Not started | — | — |

Update this table in the phase's PR. Nothing else needs to change.

## Start a phase by name

In a new chat in `~/Projects/aria`, type `phase N` (for example `phase 2`). `CLAUDE.md` tells Claude to:
1. Find the phase's row in the status table and its brief below.
2. Check the previous phase is merged on `main`. If it isn't, stop and say so.
3. Create the branch in the table and switch to it.
4. Start `/aria-spec` and wait for approval before building.

Claude can't approve acceptance criteria, merge a PR, or mark a phase finished. Those stay with Abdullah.

## Start a phase (manual brief)

1. Check the previous phase's PR is merged and `main` is up to date:
   ```bash
   cd ~/Projects/aria
   git switch main && git pull
   ```
2. Create the phase branch:
   ```bash
   git switch -c <branch-from-the-status-table>
   ```
3. Run `claude` in the repo and paste this brief, filled in:
   > Phase N of ARIA, branch `<branch>`. Read `docs/PHASES.md` (this phase's row) and `docs/PLAN.md` §7.
   > Goal: <exit evidence from §7>. Start with `/aria-spec` for the first behaviour. Do not build until I approve the acceptance criteria.

## During the phase

- Acceptance criteria first (`/aria-spec`). You approve them. Only then code or fixtures.
- Build on Sonnet (the project default). Switch to Opus with `/model opus` only for a design decision, then back.
- Run `/aria-verify` before opening the PR.
- One chat per task. If the chat gets long, start a new one from the brief rather than continuing.

## Close a phase

1. Run `/aria-verify` and paste the PASS/FAIL table into the PR description.
2. Update the status table in this file.
3. Write a `docs/learning/` entry: what you predicted, what happened, and your explanation in your own words.
4. Record the top cost from `/usage` in that entry.
5. Open the PR. You review and merge it.

## Token rules

- Start a new chat for each task, not each phase.
- Paste a brief, not the whole conversation. Point to files instead of pasting them.
- Don't run two phase chats at the same time.
- Check `/usage` before starting a large task.
- Turn off MCP connectors the project doesn't use.

## Phase briefs

Each brief is the same as the manual brief above, filled in. Sources are `docs/PLAN.md` §7 and the plan file's Part C (`~/.claude/plans/velvet-growing-fiddle.md`).

**Phase 2 — Decision model and trust fixes.** Branch `docs/phase-2-decision-model` (or `feat/<ac-id>` per change).
Goal: the four readings and the six action rules in A3, with "what would change my mind", in DataWeave with tests. Required criteria split into Verified, Needs research and Rejected, with no fixed top N (Part C item 3). Entity and event checks: domain, location, parent or franchise operator, event date vs publication date, syndicated copies counted once (item 4). Counterevidence can lower timing, which changes today's "AI can only raise" rule and needs an ADR (item 5).
Exit: all five anchor accounts get the expected action on fixtures. Today's rules are scored on the same set as the baseline.

**Phase 3 — Salesforce-native layer.** Branch `feat/phase-3-salesforce`.
Goal: custom objects for evidence, decisions and corrections, with permission sets. An LWC on Account showing the four readings, the action, evidence, and an assumption ledger where a correction recomputes the decision. The Monday queue (A9). Route field and CRM-derived signals (item 6).
Exit: Apex and LWC tests pass. The eight-locations to franchise correction flips Contact to Research on screen.

**Phase 4 — Outreach lifecycle.** Branch `feat/phase-4-outreach`.
Goal: draft → approved → dispatching → delivered / failed / unknown → replied, bound to a hash and epoch. Two test inboxes only. Reply matching.
Exit: double-click Approve sends one email. Provider accepted but CRM write failed is reconciled, not resent.

**Phase 5 — Inbound and crossover.** Branch `feat/phase-5-inbound`.
Goal: demo-request intake, confident vs ambiguous match, hold on a pending cold draft, correct timeline order (A8).
Addition (Abdullah, 2026-11-22): when a rep likes a discovered company, ARIA should be able to create a Salesforce Account for it. A new Mule endpoint (POST /api/v1/account/create) writes the company name, website, and Clay firmographics to the org. Needs /aria-spec before build — run it at the start of Phase 5.
Exit: race tests pass for request-before-send and request-after-send. "Save to Salesforce" creates an Account record from a discover result.

**Phase 6 — AI judgment and evaluation.** Branch `feat/phase-6-eval`.
Goal: split research, analysis, verification and drafting. Run 30–50 seller cases, comparing rules, AI, and AI plus verifier. Buying-group map and reply-to-next-step (item 8). Deep research mode with source packs (item 7).
Exit: error rates, review time, pass^k and cost per accepted recommendation reported.

**Phase 7 — Agentforce, observability, reporting.** Branch `feat/phase-7-observability`.
Goal: an Agentforce action that explains "why did this move". One trace ID across tools, model calls, approvals and writes. Reports and Tableau views (handoff §8). Optional Slack alert.
Exit: one run traced end to end. Funnel counts distinct accounts.

**Phase 7b — Live verification and provider swap.** Branch `feat/phase-7b-live`. Starts after Phase 0b is merged on `main`.
Goal: every feature that calls an outside service runs against the real service, and each result is logged as pass or fail with evidence. Swap Tavily for Exa: signals (4 searches per company), the `web_search` tool and deep research (6 searches). The quote and date checks depend on Tavily's snippet and published-date fields, so the verifier is checked against Exa's output. Settle the mismatch between `specs/phase-7/AC-118-121-tavily-mcp.md` (says MCP) and commit `3435fb8` (direct REST). Live calls: Clay, Exa, the model gateway, and `aria-dev` Salesforce. Abdullah sets the keys in Mule Runtime Manager. Report spend per service.
Exit: every external call has a logged live pass or a named failure. Exa replaces Tavily in code and specs. No email sent. No Salesforce write outside `aria-dev`.

**Phase 8 — Demo and story.** Branch `docs/phase-8-demo`.
Goal: the handoff §11 conversation, scripted against labelled fixtures, plus one real approved send to a test inbox.
Exit: the 90-second manager and engineer versions delivered.

## Not automated, on purpose

- Approving acceptance criteria.
- Merging PRs and pushing to `main`.
- Sending any email, including the Phase 8 "one real approved send".
- Any Salesforce write outside the `aria-dev` org.
