---
ac: AC-055
slug: dispatch-uses-stored-refresh-token
phase: 4b
status: approved
---

### AC-055: Dispatch fetches fresh access token from stored refresh token
- Seller case: Stockwise case 1 (Harbor & Pine — Contact → send)
- Scenario: aria-outreach-dispatch-http runs for an Approved record; gmail-token-{Approved_By__c} exists in Object Store ARIA_Gmail_Tokens
- Action: Mule reads refresh token, calls POST https://oauth2.googleapis.com/token with grant_type=refresh_token, gets a fresh access token, uses it as the Bearer token for drafts.send
- Expected: Gmail call succeeds; gmail.accessToken CloudHub property is NOT used; record moves to Delivered
- Must not: persist the fresh access token anywhere; must not fall back to the CloudHub property if Object Store key exists
- Verification: integration test — verify dispatch completes with Object Store token present and CloudHub property absent
- Priority: Required
- Status: approved
