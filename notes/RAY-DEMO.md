# ARIA demo for Ray (Mon Nov 16, 9:30–10:00 AM ET)

## The one-sentence pitch
"ARIA takes a seller from *who should I target* to *an approved email logged in Salesforce*. The AI does the reading and writing. MuleSoft makes it safe, connected and governed, for my web app and for any AI agent."

## Why it matters to Ray (his own words → what ARIA shows)
| Ray said | ARIA shows |
|---|---|
| "Everyone can build MCP, but the problem is how you are securing it." | ARIA's tools are an **MCP server on Mule** (MCP Connector). **API Manager approves every agent session**, and every tool call must come from that session with the same client ID. |
| "Agent fabric… governance… one unified control plane" | **One gatekeeper** (`validate-tool-calls.dwl`) checks calls from ARIA's own agent *and* outside agents. Same allowlist, same input rules. |
| "Model routing" | Each AI task has its own model in config (`ai.outreach.model`, `ai.signals.model`, `ai.propose.model`). Change it in Runtime Manager, no rebuild. |
| "How to connect to Salesforce CRM… API-led" | **Salesforce Connector** with OAuth client credentials (no password stored). It writes the Account Rating and a follow-up Task with the approved email. |
| "Easy configuration… customers run if it's complex" | Policies are configured in API Manager, not code. Salesforce, Clay and AI are switched on by properties. |
| "Don't oversell… listen" | ARIA never guesses: unknown is shown as unknown, the AI can't invent numbers, and nothing is sent without a human. |

## 5-minute demo (click path)
1. **Setup (30 s).** "Tell me about your business" → the AI drafts an ICP → *"Mule validates the AI's draft with the same rules as a saved profile before I can save it."*
2. **Find companies (45 s).** Ranked companies with Fit + Timing. *"DataWeave does all the math. Same company, same score, every time. That's auditable."*
3. **Research stripe.com (60 s).** The verdict at the top, the score breakdown, the signals with dated sources.
   - Point at an **"AI read · quote verified"** signal: *"The AI read the article and quoted the sentence. Mule checked that quote word for word against the source before DataWeave counted it."*
4. **Engage (60 s).** Draft email → the guardrail panel (every claim cited, no invented numbers) → the citations link to the real article.
   - *"The AI writes, but DataWeave decides whether it's allowed to be shown. Live testing caught a false signal from Stripe's own help docs, so I fixed the rule."*
5. **Approve & log to Salesforce (30 s)** *(if the Dev org is connected)* → open the Account (Rating Hot) and the Task with the email.
6. **Agents page (60 s).** Run the gate test: no credentials = 401, wrong secret = 401 "refused by API Manager", approved app = session + 6 tools.
   - *"Any agent, Claude or Agentforce, gets the same tools, through the same governed door. Agents can read and draft. Only a person can write to the CRM."*

**Backup if live calls fail:** the "View with sample data" toggle (clearly bannered).

## Architecture (say it in 20 seconds)
```
Browser ─▶ aria-web (Next.js, server holds creds)
              │ client_id/secret
Claude / ─▶ MCP /mcp ─┐
Agentforce            ▼
          API Manager: Client ID Enforcement (session gate for MCP)
                      ▼
          aria-mule on CloudHub 2.0  (CI/CD: GitHub → tests → Exchange → rolling deploy)
           ├─ one gatekeeper (validate-tool-calls.dwl)
           ├─ DataWeave: scoring, signal rules, quote verifier, email guardrail
           ├─ Vercel AI Gateway (model per task)
           ├─ Clay (company data) · Tavily (web search)
           ├─ Salesforce Connector (Account + Task)
           └─ Object Store (profiles, caches, MCP sessions)
```

## Likely questions → short answers
- **"Why not just let the AI score accounts?"** Ask an LLM twice and you get 78, then 85. Sales managers need the same answer every time, with a reason. So the AI makes judgments (reads articles, drafts the ICP), Mule verifies them, and DataWeave scores.
- **"How do you stop the AI hallucinating?"** It only gets numbered evidence that Mule collected. Every claim must cite an evidence ID, numbers must appear in the evidence, and quotes must match the source word for word. Otherwise the draft or finding is rejected.
- **"How is MCP secured?"** The MCP Connector's new-session listener asks API Manager (via our governed front door) whether the caller's client ID and secret are valid. No session without them. Every tool call re-checks that the session belongs to that client.
- **"Why not Flex Gateway?"** Next step: put Flex Gateway in front for MCP-specific policies (rate limits per agent, tool-level access) and register the server in Agent Fabric. Today it's Mule Gateway with Client ID Enforcement.
- **"What would you do next?"** Rate limiting per agent tier, an Agentforce action calling `account_brief`, a nightly watchlist (Mule Scheduler) that creates Salesforce tasks when a signal fires, and learning the ICP from closed-won deals in Salesforce.
- **"What broke while building it?"** Name one or two real ones:
  - In DataWeave, `not` binds looser than `and`, which would have blocked every agent call. Caught in local testing.
  - A blank Salesforce client ID stops the app starting. Fixed with placeholders and a CI fallback.

## Honest limits (say them before he asks)
- Free data only: no website traffic or headcount growth source, so those stay "unknown, not negative".
- Free AI model: emails are safe but plain. A better model is one config change (paid, not enabled).
- One Sandbox replica on a trial org. Not production-hardened (no rate-limit policy yet).

## About you (fill in before the call)
- Work authorization / sponsorship line: **TODO, your words.**
- Location: NYC, open to relocating to California.
- Why integration: "My bank internship was ETL and data-quality checks. ARIA is the same discipline (validate, transform, govern), now with AI agents in the loop."
