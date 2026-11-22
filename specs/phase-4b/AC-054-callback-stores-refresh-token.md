---
ac: AC-054
slug: callback-stores-refresh-token
phase: 4b
status: approved
---

### AC-054: OAuth callback stores refresh token per user
- Seller case: none (infrastructure)
- Scenario: Google redirects to /api/v1/gmail/oauth/callback?code=...&state={sfUserId} after rep grants consent
- Action: Mule exchanges code for tokens via POST https://oauth2.googleapis.com/token; stores {refreshToken, email, connectedAt} in persistent Object Store ARIA_Gmail_Tokens under key gmail-token-{sfUserId}
- Expected: 200 {connected: true, email: <gmail address>}; Object Store key exists and contains a non-empty refreshToken
- Must not: log or return the refresh token value; must not store the access token (it expires)
- Verification: DataWeave test on the token-store payload shape; integration: query Object Store key after callback and assert refreshToken present
- Priority: Required
- Status: approved
