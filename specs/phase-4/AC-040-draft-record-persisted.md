### AC-040: Draft record persisted with hash, epoch, and Gmail draft
- Seller case: Stockwise case 2 (Contact → draft → send)
- Scenario: `POST /api/v1/outreach/draft` returned HTTP 200 (guardrail passed, `sent: false`)
- Action: Caller posts accepted draft (subject, body, domain, recipient, correlation_id) to `POST /api/v1/outreach/save`
- Expected: Mule calls Gmail API `drafts.create` using the rep's OAuth token, creating a draft in the rep's Gmail inbox. Then one ARIA_Outreach__c record is created: Status__c = Draft, Draft_Hash__c = sha256(subject + "\n" + body, UTF-8, hex), Epoch__c = 1 (or prior epoch + 1 for same domain+recipient), Draft_Text__c, Subject__c, Domain__c, Recipient__c, Correlation_Id__c, Gmail_Draft_Id__c (the id returned by drafts.create) all set. HTTP 201 `{id, hash, epoch, gmail_draft_id}`.
- Must not: create the Salesforce record if `drafts.create` failed; create two records for the same correlation_id; create the record if the draft had `ok: false`
- Verification: `python3 tests/aria-dwtest.py` — "outreach-save: new draft creates record with correct hash and epoch"; MUnit: Gmail drafts.create called once, then Salesforce connector called once with Gmail_Draft_Id__c set
- Priority: Required
- Status: approved
