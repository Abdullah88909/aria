---
ac: AC-053
slug: oauth-consent-url
phase: 4b
status: approved
---

### AC-053: OAuth consent URL returned to LWC
- Seller case: none (infrastructure)
- Scenario: Rep clicks "Connect Gmail" in ariaEvidencePanel; no refresh token exists for their SF User Id in Object Store
- Action: LWC calls Apex getGmailAuthUrl(userId) → Apex calls GET /api/v1/gmail/oauth/start?userId={sfUserId} on Mule
- Expected: Mule returns {url: "https://accounts.google.com/o/oauth2/v2/auth?..."} with scopes https://mail.google.com/, access_type=offline, prompt=consent, state={sfUserId}; LWC opens that URL in a new tab
- Must not: store anything or call Gmail before consent is granted
- Verification: unit test — mock Mule response, assert LWC opens window with URL containing mail.google.com scope
- Priority: Required
- Status: approved
