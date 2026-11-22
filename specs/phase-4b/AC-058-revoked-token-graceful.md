---
ac: AC-058
slug: revoked-token-graceful
phase: 4b
status: approved
---

### AC-058: Refresh token revoked by rep in Google — graceful re-consent prompt
- Seller case: none
- Scenario: Rep revoked ARIA's access in Google account settings; dispatch runs and the token refresh call returns invalid_grant
- Action: Mule catches the 400 from Google token endpoint, deletes the stale Object Store key
- Expected: 422 {error: "GMAIL_TOKEN_REVOKED", message: "Gmail connection expired. Please reconnect.", correlation_id: ...}; record stays Approved; LWC shows "Connect Gmail" on next load
- Must not: retry the revoked token; must not leave the stale key in Object Store
- Verification: integration test — mock Google token endpoint returning invalid_grant → assert 422 + Object Store key deleted
- Priority: Should
- Status: approved
