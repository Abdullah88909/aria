### AC-042: Approve binds to exact hash+epoch; second call is a no-op
- Seller case: Stockwise case 2
- Scenario: ARIA_Outreach__c Id=X, Status__c = Draft, Draft_Hash__c = H, Epoch__c = E
- Action: Rep calls `POST /api/v1/outreach/approve {id: X}` twice in rapid succession
- Expected: First call: Status__c → Approved, Approval_Hash__c = H, Approval_Epoch__c = E, Approved_By__c, Approved_At__c set. HTTP 200 `{approved: true}`. Second call: HTTP 200 `{approved: true, already_approved: true}`, no field changes, no additional Salesforce writes.
- Must not: transition to Dispatching during this call; allow approval of a Voided, Delivered, or Failed record; approve when current Draft_Hash__c ≠ Approval_Hash__c
- Verification: MUnit: approve twice → Salesforce update called exactly once; DataWeave test: idempotency path returns `already_approved: true`
- Priority: Required
- Status: approved
