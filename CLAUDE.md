# ARIA — working rules for Claude Code

ARIA is a decision assistant a sales rep can argue with: one action per account
(Contact, Research, Watch, Skip), every fact behind it visible, and a safe path through
CRM, approval, send, inbound and outcome. Full plan: `docs/PLAN.md` (Part A product, Part B engineering).

**Start every new chat by reading `docs/HANDOFF.md`.** It says what is merged, what is in progress and what to do next.

## The product rule

The AI reads and writes drafts. MuleSoft verifies, connects and governs. DataWeave does the math.
A model's answer is never permission to act.

## Repo map

| Path | What |
|---|---|
| `aria-mule/` | Mule 4 app. Flows in `src/main/mule/`, logic in `src/main/resources/dw/` |
| `aria-web/` | Next.js dev/demo console (port 3005) |
| `tests/aria-dwtest.py` | Offline DataWeave checks (no network, no keys) |
| `specs/` | Acceptance criteria. `specs/current/` = what the code does today (mined) |
| `evals/` | Seller cases; `evals/expected/` = labelled answers (judge-owned) |
| `docs/` | Plan, ADRs (`docs/adr/`), learning log (`docs/learning/`) |
| `.claude/` | Settings, hooks, skills, agents for this repo |

## Gates (run `/aria-verify` to run them all)

| Gate | Command (from repo root) |
|---|---|
| DataWeave checks | `python3 tests/aria-dwtest.py` — must exit 0; any FAIL exits 1 |
| Exit-code canary | `python3 tests/test_dwtest_exit.py` — proves a failing check exits 1 |
| Mule package | `cd aria-mule && mvn -B -ntp package` (needs Java 17 and Exchange login) |
| Web types | `cd aria-web && npm run typecheck` |
| Mule flow map | `python3 tests/test_mule_graph.py` |

**Mule questions** ("what calls this .dwl", "where is the Task written"): run
`python3 scripts/mule-graph.py --explain "<flow, .dwl or Salesforce object>"` before grepping the XML.
It prints callers and callees with file:line, for free.

Local tools live in `~/.local/bin` (`mvn`, `dw`, `sf`). Set `DW_HOME=~/.local/opt/dw-2.12.3` for `dw`.
Never change system Java; set `JAVA_HOME` per command.

## Red lines (hooks enforce most of these; do not work around a hook)

- Never read, print or paste secrets: `.env*`, `**/secrets*`, `.anypoint-deploy.env`, `.clay-oauth.json`.
- Never deploy or write to any Salesforce org except the `aria-dev` alias or a scratch org.
- Never send email to a real recipient. Test inboxes only, and only after a human approves.
- Never push to `main`, force-push, or merge. Abdullah merges.
- In a build loop (`ARIA_LOOP=build`) never edit `specs/**`, `evals/expected/**` or CI gate files.
  The builder cannot move the goalposts.
- Never weaken, skip or delete a test to make a gate pass.

## How to work here

- **Teach while doing.** One concept at a time, plain words. Ask Abdullah for a prediction
  before showing evidence. Use `/aria-session` to open and close a learning session.
- **Be honest about state.** Say working / tested / mocked / configured / planned / unverified.
  Fixture output is not research; a `requires_review` flag is not an approval system.
- **Simple comments.** New or changed code gets short, plain comments on each meaningful line
  (XML: a comment before each element; Python/DataWeave: inline). JSON has no comments.
- **Specs before code.** New behaviour starts with `/aria-spec` (AC-NNN). Abdullah approves ACs.
- **Loops.** Before any `/goal`, `/loop` or `/schedule`, run `/aria-loop-check`.
  Every loop needs a machine-decidable done condition, a turn cap and a judge it cannot edit.
- **Deterministic checks first,** model judges only for what tests cannot decide.

## Starting a phase

If the user says "phase N" (for example "phase 2"):
1. Read the phase's row in `docs/PHASES.md` (status table) and its brief under "Phase briefs".
2. Check the previous phase is merged on `main` (`git fetch`, then look at its PR). If it isn't merged, stop and say so.
3. Create the branch named in the table and switch to it. Don't start on `main`.
4. Run `/aria-spec` for the first behaviour and wait for Abdullah to approve the acceptance criteria before building.

Never approve acceptance criteria, merge a PR, or mark a phase finished. Those are Abdullah's.

## Model routing and usage rules (plan §B4a)

Cheapest model that is good enough; Opus only for judgment.

| Work | Model / effort | Set in |
|---|---|---|
| Main build session | Sonnet / medium | `.claude/settings.json` `"model": "sonnet"` |
| Design (ADRs, product decisions, hard debugging) | Opus / high | `/model opus` for that session, then back |
| Codebase search | Haiku / low | `.claude/agents/Explore.md` (overrides the built-in Explore) |
| `aria-verify` | Haiku / low | skill frontmatter |
| `aria-spec`, `aria-loop-check`, `aria-session` | Sonnet / medium | skill frontmatter |
| `spec-miner`, `silent-failure-hunter` (and later reviewers, `builder`) | Sonnet / medium | agent frontmatter |
| `planner` (and later `security-reviewer`, `claim-judge`) | Opus / high | agent frontmatter |

1. One task per session. Start a new session rather than stretching a long one; `/compact` at phase boundaries.
2. Subagent reports stay under 300 words, with file:line references and no pasted file contents.
3. Never read a file over about 40 KB whole (`tests/aria-dwtest.py` is ~150 KB); read the located lines.
4. Check `/usage` at the end of each session and note the top cost in the `docs/learning/` entry.

## Skills and agents

Skills: `aria-verify`, `aria-spec`, `aria-session`, `aria-loop-check`.
Agents: `Explore` (Haiku search), `spec-miner` (writes `specs/current/` only), `planner` (read-only),
`silent-failure-hunter` (read-only; the exit-code bug is its archetype).
Several are adapted from ECC (github.com/affaan-m/ECC, MIT); ECC itself is not installed.
