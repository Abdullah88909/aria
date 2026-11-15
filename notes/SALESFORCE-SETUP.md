# Connect ARIA to Salesforce (about 10 minutes, all clicks are yours)

ARIA logs in with **OAuth 2.0 Client Credentials**: a Salesforce app gives Mule a key and a secret, and no Salesforce password is ever stored. ARIA only uses standard objects: **Account** (Name, Website, Rating, Description) and **Task**.

Never paste the key or secret into chat. They go straight into GitHub secrets (step 4).

## 1. Get a free Developer Edition org
- Sign up at https://developer.salesforce.com/signup (free, does not expire while you use it).
- Confirm the email and set your password (you do this, not Claude).

## 2. Create the app (External Client App)
Setup (gear icon) → Quick Find **"External Client App Manager"** → **New External Client App**:
- **Name:** `ARIA`. **Contact email:** yours. **Distribution state:** Local.
- **Enable OAuth:** on.
  - **Callback URL:** `https://login.salesforce.com/services/oauth2/success` (required, not used).
  - **OAuth scopes:** add **Manage user data via APIs (api)**.
  - **Flow enablement:** tick **Enable Client Credentials Flow**.
- **Create.**

(Older UI: Setup → App Manager → New Connected App, with the same options.)

## 3. Let the app act as you
In the new app → **Policies** tab → **Edit**:
- **OAuth Policies:** tick **Enable Client Credentials Flow**.
- **Run As:** pick your own user.
- **Save.**

Then **Settings** tab → **OAuth Settings** → **Consumer Key and Secret**. Salesforce emails you a code, and then shows both values. Keep that tab open.

Your token URL is your My Domain plus a fixed path:
- Setup → Quick Find **"My Domain"** → copy the domain, for example `orgfarm-1234.develop.my.salesforce.com`.
- Token URL = `https://<that domain>/services/oauth2/token`.

## 4. Put the three values into GitHub (not chat)
GitHub → `Abdullah88909/aria` → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret name | Value |
|---|---|
| `ARIA_SF_CLIENT_ID` | the Consumer Key |
| `ARIA_SF_CLIENT_SECRET` | the Consumer Secret |
| `ARIA_SF_TOKEN_URL` | `https://<your domain>/services/oauth2/token` |

## 5. Redeploy
GitHub → **Actions** → **Deploy aria-mule** → **Run workflow** (main). Or tell Claude "redeploy" and it will start the same workflow. It takes about 8 minutes.

## 6. Check
- In ARIA, open any company → Engage → draft → **Approve & log to Salesforce**.
- Or ask Claude to run the live check: `GET /api/v1/crm/status` should say `connected: true` with your org name.

In Salesforce you'll see the Account with its **Rating** (Hot/Warm/Cold from the verdict) and a **Task** "ARIA: …" holding the verdict, evidence and the approved email.

## If it says "connected: false"
- **Client Credentials Flow** must be enabled in **both** places (step 2 and step 3), and **Run As** must be set.
- The token URL must use **your My Domain**, not `login.salesforce.com`.
- New apps can take 2–10 minutes to start working after you save them.
