# ARIA handoff

Read this first in any new chat. It says where the project is and what to do next.
Full plan: `docs/PLAN.md`. Phase table and briefs: `docs/PHASES.md`. Working rules: `CLAUDE.md`.

Last updated: 2026-11-26 (Phase 0b in progress on `chore/harness-2`).

## Where things stand

| Phase | Name | State | PR |
|---|---|---|---|
| 0 | Workspace and harness | Merged | #1 |
| 0b | Harness completion (skills, agents, model routing, handoff) | Committed on `chore/harness-2` (`68cba32`), not yet merged | — |
| 1 | Discovery and decisions | Merged | #5, #13 |
| 2 | Decision model and trust fixes | Merged | #7–#11 |
| 3 | Salesforce-native layer | Merged | #12, #14 |
| 3b | Route field and Monday queue | Merged | #23 |
| 3c | Action override UI | Merged | #25 |
| 4 | Outreach lifecycle | Merged | #15–#20 |
| 5 | Inbound and crossover | Merged | #22, #24 |
| 6 | AI judgment and evaluation | Merged | #27 |
| 7 | Agentforce, observability, reporting | Merged | #28 |
| 7b | Live verification and provider swap (Tavily to Exa) | Planned, after 0b; branch `feat/phase-7b-live` | — |
| 8 | Demo and story | Not started | — |

Check the PR state with `gh pr list --state all` before trusting this table. Merged PRs are the source of truth.

## Next step

1. Merge Phase 0b: push `chore/harness-2` (commit `68cba32`), open the PR, and merge it on `main`.
2. Start Phase 7b in a new chat in `~/Projects/aria` by typing `phase 7b`. Claude reads the row and brief in `docs/PHASES.md`, checks 0b is merged, creates `feat/phase-7b-live`, and runs `/aria-spec`.
3. Abdullah approves the 7b acceptance criteria before any code. Then swap Tavily for Exa and run the external calls live.

## Open decisions

- Phase 7 exit criteria were not checked against the code. PR #28 is merged, but its title does not mention the Agentforce action, the Reports or Tableau views, or the Slack alert.
- Tavily spec and code disagree. `specs/phase-7/AC-118-121-tavily-mcp.md` says MCP. Commit `3435fb8` moved it to direct REST. 7b settles this.
- The model call path is unclear. The repo calls the Vercel AI Gateway, but commit `79f9b70` says the decision moved to the direct Anthropic API. Check the code before relying on either.
- graphify (`docs/PLAN.md` §4b) is not decided.
- Codex copy (`AGENTS.md`, `.agents/`, `.codex/`) is not tracked in git yet.

## Rules that never change

- Abdullah approves acceptance criteria and merges. Claude does not approve or merge, unless `CLAUDE.md` is changed.
- No email to real recipients. Test inboxes only, after approval.
- Salesforce writes only to the `aria-dev` org or a scratch org.
- Keys live in Mule Runtime Manager or the GitHub secrets. Never paste them into chat or the repo.
- Never push to `main` or force-push.
