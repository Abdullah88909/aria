### AC-046: Reconciliation resolves Unknown records — no resend
- Seller case: none
- Scenario: One or more ARIA_Outreach__c records with Status__c = Unknown and Provider_Message_Id__c (Gmail message_id) set
- Action: Mule scheduled flow (or `POST /api/v1/outreach/reconcile`) runs
- Expected: For each Unknown record, because Gmail has no delivery-status lookup API, Mule treats a record with a confirmed Gmail message_id as delivered after a configurable TTL (default 30 min from Dispatching_At__c, property `outreach.reconcileTtlMinutes`). Status__c → Delivered. A record with no Provider_Message_Id__c after the TTL (Gmail call never returned) → Status__c = Failed. HTTP 200 `{reconciled: N, resolved: [{id, new_status}]}`.
- Must not: call Gmail's send API; create a new outbound message; update records not in Unknown status; set Delivered before the TTL has elapsed
- Verification: MUnit: Unknown record with message_id + elapsed > 30 min → record = Delivered, no Gmail send call; Unknown record with no message_id + elapsed > TTL → record = Failed
- Priority: Required
- Status: approved

<!-- Note: Gmail does not expose a per-message delivery receipt API. "Delivered" here means Gmail accepted the message for delivery (API returned success). End-to-end receipt confirmation is out of scope. -->
