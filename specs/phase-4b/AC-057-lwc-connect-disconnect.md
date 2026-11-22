---
ac: AC-057
slug: lwc-connect-disconnect
phase: 4b
status: approved
---

### AC-057: LWC shows connection status; rep can disconnect
- Seller case: none
- Scenario: Rep opens ariaEvidencePanel; a Gmail token exists for their user
- Action: LWC calls getGmailConnectionStatus(userId) → Mule GET /api/v1/gmail/oauth/status?userId=...
- Expected: Shows "Gmail connected: {email}" with a "Disconnect" button; clicking Disconnect calls DELETE /api/v1/gmail/oauth/token?userId=... → Mule deletes the Object Store key → 200 {disconnected: true}; UI reverts to "Connect Gmail"
- Must not: show the refresh token or access token anywhere in the UI
- Verification: Jest tests — connected state shows email + Disconnect; disconnected state shows Connect button; Disconnect click calls the correct Apex method
- Priority: Should
- Status: approved
