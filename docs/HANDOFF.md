# ARIA handoff

Read this first in any new chat. It says where the project is and what to do next.
Full plan: `docs/PLAN.md`. Phase table and briefs: `docs/PHASES.md`. Working rules: `CLAUDE.md`.

Last updated: 2026-11-27 (Phase 7b in progress on `feat/phase-7b-live` — Groups 1–5 committed, PR pending).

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
| 7b | Live verification and provider swap (Tavily to Exa) | In progress on `feat/phase-7b-live` — Groups 1–5 committed (same-score fix, Exa swap, Apollo+AI wiring, UI, logging) | — |
| 8 | Demo and story | Not started | — |

Check the PR state with `gh pr list --state all` before trusting this table. Merged PRs are the source of truth.

## Next step

1. Open a PR from `feat/phase-7b-live` → `main` and merge it.
2. Set keys in Mule Runtime Manager (see **Live test** section below).
3. Run the live test to confirm every external call logs pass or a named failure.

## Live test (AC-163)

Run after merging `feat/phase-7b-live` and deploying to CloudHub.

### Keys to set in Mule Runtime Manager

| Property | What |
|---|---|
| `search.apiKey` | Exa API key |
| `apollo.apiKey` | Apollo API key |
| `anthropic.apiKey` | Anthropic API key |
| `sf.clientId` / `sf.clientSecret` / `sf.tokenUrl` | Salesforce Connected App (aria-dev org) |

### Test command

```bash
curl -s -X POST https://<your-cloudhub-host>/api/v1/crm/sync \
  -H "Content-Type: application/json" \
  -H "client_id: <client_id>" \
  -H "client_secret: <client_secret>" \
  -d '{"domain":"stripe.com","profileId":"<your_profile_id>"}' | jq .
```

### Log lines to check (CloudHub → Logs)

```
ARIA svc=exa status=200 latency_ms=... ok=true
ARIA svc=apollo status=200 latency_ms=... ok=true
ARIA svc=anthropic status=200 latency_ms=... ok=true
ARIA crm_sync_summary icp=pass signals=pass apollo=pass ai=pass sf=pass
```

If a service is not configured its log will show `ok=false` or the summary will show `skip`. Each named failure is the signal to set that key in Runtime Manager.

## Open decisions

- Phase 7 exit criteria were not checked against the code. PR #28 is merged, but its title does not mention the Agentforce action, the Reports or Tableau views, or the Slack alert.
- Tavily/MCP mismatch: **resolved** — Exa via direct REST; AC-118-121 superseded; ADR-0005 written.
- Model call path: **resolved** — direct Anthropic API (`ARIA_Anthropic` HTTP config in `pipeline-analysis-ai.xml`); Vercel AI Gateway no longer used.
- graphify (`docs/PLAN.md` §4b) is not decided.
- Codex copy (`AGENTS.md`, `.agents/`, `.codex/`) is not tracked in git yet.

## Rules that never change

- Abdullah approves acceptance criteria and merges. Claude does not approve or merge, unless `CLAUDE.md` is changed.
- No email to real recipients. Test inboxes only, after approval.
- Salesforce writes only to the `aria-dev` org or a scratch org.
- Keys live in Mule Runtime Manager or the GitHub secrets. Never paste them into chat or the repo.
- Never push to `main` or force-push.
