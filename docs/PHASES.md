# ARIA phase runbook

How to move from one phase to the next. One phase = one branch = one PR = one fresh Claude Code chat.
Abdullah approves acceptance criteria and merges every PR. No loop does either.

## Status

| Phase | Name | Status | Branch | PR |
|---|---|---|---|---|
| 0 | Workspace and harness | Merged | `chore/harness` | #1 |
| 1 | Discovery and decisions (no product code) | Not started | `docs/phase-1-discovery` | — |
| 2 | Decision model and trust fixes | Not started | — | — |
| 3 | Salesforce-native layer | Not started | — | — |
| 4 | Outreach lifecycle | Not started | — | — |
| 5 | Inbound and crossover | Not started | — | — |
| 6 | AI judgment and evaluation | Not started | — | — |
| 7 | Agentforce, observability, reporting | Not started | — | — |
| 8 | Demo and story | Not started | — | — |

Update this table in the phase's PR. Nothing else needs to change.

## Start a phase (in a new chat)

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

## Not automated, on purpose

- Approving acceptance criteria.
- Merging PRs and pushing to `main`.
- Sending any email, including the Phase 8 "one real approved send".
- Any Salesforce write outside the `aria-dev` org.
