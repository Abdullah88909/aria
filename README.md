# ARIA: the governed GTM agent

ARIA (Agentic Revenue Intelligence) takes a B2B seller from *"who should I target?"* to *"an approved email logged in Salesforce"*.

**The design rule:** the AI reads and writes. MuleSoft verifies, connects and governs. DataWeave does the math.

## The workflow

| Stage | What it does | AI's job | MuleSoft's job |
|---|---|---|---|
| Define | Build your ideal customer profile (ICP) from a description of your business | Drafts the ICP | Validates the draft with the same rules as a saved profile; stores it in Object Store |
| Find | Find real companies that match | Writes a "why it fits" line | Calls Clay inside a budget guard; searches only company sizes that can fit |
| Prioritize | Fit (0–100) and Timing give one verdict, e.g. "Good fit, reach out now" | None | Deterministic DataWeave scoring and signal rules |
| Research | Buying signals with dated sources | Reads the news and quotes the sentence behind each finding | Verifies every quote word for word against the source before it counts |
| Engage | A grounded outreach email | Writes it, citing evidence for every claim | Rejects uncited claims, invented numbers and fake placeholders |
| Sync | Account rating and a follow-up Task in Salesforce | None | Salesforce Connector (OAuth client credentials). Only a person can trigger it. |
| Monitor | Watchlist re-checked daily; alerts when timing turns | None | Mule Scheduler, snapshots in Object Store, fixed diff rules |
| Agents | Claude, Agentforce or any MCP client can use the same tools | Picks which tool to call | MCP Connector; API Manager approves every session; one gatekeeper; rate limit |

## Architecture

```
Browser ─▶ aria-web (Next.js; credentials stay on the server)
AI agents ─▶ /mcp ─┐
                   ▼
        API Manager: Client ID Enforcement
                   ▼
        aria-mule on CloudHub 2.0
          ├─ validate-tool-calls.dwl   one gatekeeper for the internal agent and outside agents
          ├─ DataWeave                 scoring, signal rules, quote verifier, email guardrail, alert diff
          ├─ Vercel AI Gateway         a model per task, set in config
          ├─ Clay · Tavily             company data and web search
          ├─ Salesforce Connector      Account + Task
          └─ Object Store              profiles, watchlist, alerts, caches, MCP sessions
```

CI/CD: every push to `main` that touches `aria-mule/` runs the offline DataWeave checks, publishes to Exchange, and does a rolling deploy to CloudHub 2.0 (`.github/workflows/deploy-mule.yml`).

## Repo

| Path | What |
|---|---|
| `aria-mule/` | The Mule 4 app. Flows in `src/main/mule/`, all logic in `src/main/resources/dw/`. |
| `aria-web/` | The Next.js web app (`npm run dev`, port 3005). `?sample=1` shows labelled sample data. |
| `tests/aria-dwtest.py` | Offline DataWeave checks (no network, no keys). Run `python3 tests/aria-dwtest.py`. |
| `notes/RAY-DEMO.md` | Demo script and talking points. |
| `notes/SALESFORCE-SETUP.md` | How to connect a Salesforce org. |

## Security

- No secret is in the repo. Keys live in Runtime Manager protected properties and GitHub secrets.
- Every REST route and every MCP session needs an API Manager client app. A session ID alone is not enough: each tool call must carry the same client ID.
- AI agents can read and draft. They cannot write to Salesforce.
- Logs carry correlation IDs and error types, never company data, request bodies or keys.

## Honest limits

- No free source for tech stack, website traffic or headcount growth. Those show as "unknown", never guessed.
- The free AI model writes plain emails. A better model is one config change.
- One Sandbox replica on a trial org.
