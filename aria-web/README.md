# ARIA web: account research, powered by MuleSoft

A Next.js front end for the **aria-mule 0.6.0** Experience API on CloudHub. The browser never sees credentials:
every call goes through this app's server routes (`app/api/**`), which add `client_id` / `client_secret` headers server-side.

## Two core modes
1. **Find companies** (home, `/`): pick an ICP profile, a limit and filters, and get a ranked list of matching companies.
   *Waiting on backend:* `POST /api/v1/companies/discover` doesn't exist yet. Until Mule answers anything other than 404/501, the screen shows
   "Coming soon: not connected yet". It **never** shows fake companies, not even in sample mode.
2. **Research a company** (`/accounts`, `/accounts/<domain>`): enter up to 10 domains to get score, tier, breakdown, missing data, buying signals (top 5) and a link to ask the AI.

Also: **AI chat** (`/chat`) and **Setup / ICP** (`/setup`, AI-first: describe, then review the proposal, then confirm; weights live behind "Advanced").

## Run it locally
```bash
npm install
# fill in .env.local (below)
npm run dev        # http://localhost:3005
```
No credentials yet? Add `?sample=1` to any URL (or click "View with sample data") for a clearly bannered sample mode.

## .env.local
| Key | Value | Where to find it |
|---|---|---|
| `ARIA_URL` | `https://aria-mule-ma-qni36i.5sc6y6-1.usa-e2.cloudhub.io` | Runtime Manager → aria-mule → Public endpoint |
| `ARIA_CLIENT_ID` | the client app's ID | Anypoint **Exchange** → My applications → (the app contracted to the ARIA API instance) → Client ID |
| `ARIA_CLIENT_SECRET` | the client app's secret | same page → Show secret |

The ARIA API instance in **API Manager** uses Client ID Enforcement, so the app must have an approved contract with it.
No `NEXT_PUBLIC_` prefix. These are server-only. `.env*.local` is git-ignored.

## Deploy to Vercel (when ready)
1. Push this folder to a Git repo, then Vercel → New Project → import it (framework: Next.js).
2. Project → Settings → Environment Variables: add the three keys above (Production + Preview).
3. Deploy. Long calls need up to 300 s: route handlers set `maxDuration = 300` (on the Hobby plan the ceiling may be lower; Pro allows 300 s).

## What's live vs. waiting on backend
| Feature | App route | Mule route | Status |
|---|---|---|---|
| Health | `GET /api/health` | `GET /health` | Live (needs creds; returns 401 without) |
| Score accounts | `POST /api/icp/score` | `POST /api/v1/icp/score` | Live |
| Buying signals | `POST /api/signals` | `POST /api/v1/signals` (max 5) | Live |
| AI chat | `POST /api/ask` | `POST /api/v1/ask` | Live |
| Profiles | `GET/PUT/DELETE /api/icp/profiles[/name]` | same under `/api/v1` | Live |
| ICP proposal | `POST /api/icp/propose` | `POST /api/v1/icp/propose {businessDescription, level?}` | **Backend 0.7.0 (deploy pending).** Falls back to `/ask` + template rules ONLY if Mule answers 404/501 (older backend) |
| Find companies | `POST /api/companies/discover` | `POST /api/v1/companies/discover` | **Backend 0.7.0 (deploy pending).** Shows "coming soon" while Mule answers 404/501 |

### Discover contract (confirmed for 0.7.0)
Request `{ profileId, limit (1-50), filters: { regions?, min_employees?, tiers?, exclude_domains? } }`.
Response `{ results: [{ domain, company, score, tier, top_signals: [{signal, strength}] | string[], why_fits }], profile?, icp_name? }`
(`companies` is accepted as an alias of `results`; `why`/`reason` as aliases of `why_fits`).

## File map
- `app/page.tsx`: Find companies (home) · `app/accounts/*`: Research · `app/chat`: AI chat · `app/setup`: ICP · `app/about`: how it works
- `app/api/**`: server routes (the only code that talks to Mule)
- `lib/server/aria.ts`: reads env, adds credential headers, 295 s timeout, normalizes errors
- `lib/server/sample.ts`: sample data (only in sample mode, bannered)
- `lib/icp.ts`, `lib/propose.ts`: ICP model, template rules, AI proposal parsing
- `components/*`: UI kit (shadcn-style), shell, states, signals

## Known gaps
- `/health` isn't public (401 without credentials), so the indicator says "Credentials needed" until creds are set.
- `/ask` keeps no conversation history and caps questions at 2000 characters.
- Guided ICP editing covers 5 criteria (employees, industry, revenue, region, tech_stack); funding/company_type from a loaded profile are dropped with a notice.
- Sample-mode profiles live in memory only. (0.7.0 saves per-criterion `reason` and `pain_points` with each profile.)
- Discover: results whose domain ends in `.example` get a MOCK DATA badge; meta (`clay_results_used`, `cached`, `budget`) is shown as a small note.
- Weights are AI recommendations, not validated predictions, until calibrated with won/lost data.

## Profiles in the UI
- The backend's built-in profile (`default`) is hidden everywhere; users only see profiles they saved. With none saved, Find companies and Research show a "Set up your profile" empty state.
- Preselection: the most recently saved profile, using `updated_at` (else `saved_at`) from `GET /api/v1/icp/profiles`. Only if the API sends no timestamps does it fall back to the name remembered in localStorage (`aria:lastSavedProfile`) after a successful PUT.

## Look and feel
- Dark and light themes (toggle in the header, follows the system until you pick; saved in localStorage as `aria:theme`; `?theme=light|dark` also works). Palettes are CSS variables in `app/globals.css`, so every Tailwind colour class works in both themes.
- Cmd/Ctrl+K opens a quick switcher. Motion is 150-250 ms CSS only and is switched off for prefers-reduced-motion.

## Company autocomplete

On **Research a company** you can type a company name. The server route `/api/companies/suggest?q=` asks free, keyless sources and returns `{name, domain, logoUrl}`. Picking a suggestion adds its **domain**, and only the domain is sent to Mule. Clay is called only after you pick, through the existing score/signals routes. Rows without a domain are dropped, and nothing is invented.

- Sources, in order: Brandfetch Search (only if `BRANDFETCH_CLIENT_ID` is set; free, server-side, blank by default), then Clearbit Autocomplete (free, no key), then Wikidata (CC0, no key; the fallback).
- Each source has a 2.5 s timeout. Results go into an in-memory LRU cache: 500 queries for 24 h.
- If every source fails, the route returns `{available:false}` and the box says `Press Enter to research "<text>" as a domain`. Typing a raw domain plus Enter, and pasting, always work.
- Logos come from `/api/logo?domain=`, a cached proxy for DuckDuckGo's favicon service. It answers 404 when there's no icon, and the UI then shows a letter avatar. The browser only ever talks to this app.
- Testing overrides (not secrets): `CLEARBIT_SUGGEST_URL`, `WIKIDATA_API_URL`, `LOGO_ICON_URL`.
