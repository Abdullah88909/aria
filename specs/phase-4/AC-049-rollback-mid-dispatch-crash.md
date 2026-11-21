### AC-049: Mid-dispatch crash leaves Unknown; reconciliation recovers without resending
- Seller case: none
- Scenario: Mule restarts after Gmail accepted `drafts.send` but before the Salesforce write completed; record is stuck at Status__c = Claimed or Dispatching with Provider_Message_Id__c set
- Action: Reconciliation flow runs (AC-046) on startup or on schedule
- Expected: Reconciliation finds the Claimed/Dispatching record, sees Provider_Message_Id__c is set (Gmail accepted), and after the TTL (AC-046) sets Status__c = Delivered. No second Gmail call made. A Claimed record with no Provider_Message_Id__c after a configurable timeout (default 10 min) is set to Failed.
- Must not: call Gmail `drafts.send` again; re-dispatch a Claimed or Dispatching record; leave a stale Claimed record indefinitely
- Verification: MUnit: pre-create Claimed record with Provider_Message_Id__c → run reconcile → Gmail send never called, record = Delivered after TTL; Claimed with no message_id + elapsed > timeout → record = Failed
- Priority: Required
- Status: approved
