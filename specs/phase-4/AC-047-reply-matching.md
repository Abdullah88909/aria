### AC-047: Reply matched to Delivered record by Gmail thread ID
- Seller case: none
- Scenario: A reply arrives in a test Gmail inbox on the same thread as a Delivered record
- Action: Mule scheduled poller (or Gmail push notification via Pub/Sub) calls Gmail API `threads.get(threadId)` for Delivered records with no Replied_At__c
- Expected: When the thread contains a message not sent by ARIA (i.e. a reply), the matching ARIA_Outreach__c record has Status__c → Replied, Replied_At__c = now, Reply_Snippet__c = first 280 characters of the reply body (plain text, HTML stripped). HTTP 200 from match endpoint.
- Must not: match by domain or recipient alone (must require Gmail threadId match); update a record not in Delivered status to Replied; store full reply body in Salesforce
- Verification: MUnit: mock Gmail threads.get returning a reply message → record = Replied, snippet ≤ 280 chars; mock returning thread with only the outbound message → no status change
- Priority: Should
- Status: approved

<!-- Note: Gmail threadId is returned by the messages.send API and stored as Thread_Id__c on ARIA_Outreach__c. -->
