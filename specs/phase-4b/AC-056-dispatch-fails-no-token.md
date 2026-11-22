---
ac: AC-056
slug: dispatch-fails-no-token
phase: 4b
status: approved
---

### AC-056: Dispatch fails clearly when no Gmail token is stored
- Seller case: none
- Scenario: Dispatch called for an Approved record whose Approved_By__c has no entry in ARIA_Gmail_Tokens
- Action: Mule attempts to retrieve gmail-token-{userId}, gets empty result
- Expected: 422 {error: "GMAIL_NOT_CONNECTED", message: "Rep has not connected a Gmail account.", correlation_id: ...}; record stays Approved, no Claimed write, no Gmail call
- Must not: fall back to CloudHub gmail.accessToken; must not write any state change to Salesforce
- Verification: DataWeave test on the 422 response shape; integration: dispatch with no token stored → assert 422 and SF record still Approved
- Priority: Required
- Status: approved
