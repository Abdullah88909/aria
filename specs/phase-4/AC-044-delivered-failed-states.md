### AC-044: Delivered and Failed states set after Gmail API response
- Seller case: none
- Scenario: Gmail API `drafts.send` call made during dispatch (AC-043)
- Action: (a) Gmail returns 2xx with message_id and threadId. (b) Gmail returns 4xx/5xx error.
- Expected: (a) Status__c = Delivered, Provider_Message_Id__c = message_id, Thread_Id__c = threadId, Delivered_At__c = now, dispatch endpoint returns HTTP 200 `{status: "delivered", thread_id}`. (b) Status__c = Failed, Provider_Error__c = Gmail error code, dispatch endpoint returns HTTP 502 `{error: "GMAIL_SEND_FAILED"}`.
- Must not: retry a Failed dispatch automatically; leave a record in Dispatching state after the Gmail call completes
- Verification: MUnit: mock Gmail drafts.send 200 → record = Delivered with Thread_Id__c set; mock Gmail 500 → record = Failed, no retry
- Priority: Required
- Status: approved
