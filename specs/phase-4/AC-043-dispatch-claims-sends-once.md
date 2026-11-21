### AC-043: Dispatch claims the record and sends exactly one email via Gmail
- Seller case: Stockwise case 2
- Scenario: ARIA_Outreach__c Id=X, Status__c = Approved, Gmail_Draft_Id__c set, allowlist check passes
- Action: Rep tells ARIA to send; LWC calls `POST /api/v1/outreach/dispatch {id: X}`; a second concurrent call arrives before the first completes
- Expected: Mule sets Status__c = Claimed first (preventing concurrent sends), then calls Gmail API `drafts.send(Gmail_Draft_Id__c)`. Gmail sends the email from the rep's account. Second concurrent call sees Status__c = Claimed and returns HTTP 409 `{error: "ALREADY_CLAIMED"}` without calling Gmail.
- Must not: dispatch a record with Status__c ≠ Approved; call Gmail if the allowlist check fails; call `drafts.send` more than once for the same record
- Verification: MUnit: two concurrent dispatch calls → mock Gmail drafts.send called exactly once; status after first call = Dispatching (or Delivered per AC-044)
- Priority: Required
- Status: approved
