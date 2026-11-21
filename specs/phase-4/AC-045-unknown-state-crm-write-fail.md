### AC-045: Unknown state when Gmail accepted but CRM write fails
- Seller case: none
- Scenario: Gmail API `drafts.send` returns 2xx with message_id; subsequent Salesforce write (setting Delivered) throws
- Action: Mule catches the Salesforce write error
- Expected: Mule preserves the Gmail message_id and sets Status__c = Unknown on a compensating write. Dispatch endpoint returns HTTP 202 `{status: "unknown", message_id}`. No second Gmail call made.
- Must not: return HTTP 500 in a way that causes the caller to retry the full dispatch (which would call drafts.send again on a draft that is already sent); lose the Gmail message_id or thread_id
- Verification: MUnit: mock Gmail success + Salesforce write throws → Gmail drafts.send called exactly once, record = Unknown (or logged), HTTP 202
- Priority: Required
- Status: approved
