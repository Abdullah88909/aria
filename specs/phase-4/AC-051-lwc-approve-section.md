### AC-051: LWC Approve section on the Phase 3 evidence panel
- Seller case: Stockwise case 2
- Scenario: Rep is viewing the Phase 3 evidence panel LWC on an Account where ARIA_Outreach__c record exists with Status__c = Draft and Gmail_Draft_Id__c set
- Action: Rep clicks "Approve & Send"; a confirmation modal appears showing subject, first 60 characters of body, and recipient domain; rep clicks "Confirm"
- Expected: LWC calls `POST /api/v1/outreach/approve {id}` then immediately `POST /api/v1/outreach/dispatch {id}`. Mule calls Gmail `drafts.send` — email goes out from the rep's Gmail account. Button is disabled after first click (no double-submit). Panel shows "Sending…" then updates to "Delivered" or "Failed" once dispatch responds. A note "Review draft in Gmail before confirming" is shown above the button. No page reload required.
- Must not: call dispatch before approve succeeds; show the full recipient email address (domain only); allow Confirm to be clicked twice
- Verification: Jest test: mock approve + dispatch returning success → panel shows "Delivered"; mock dispatch returning HTTP 502 → panel shows "Failed — check Salesforce record"; button disabled state prevents second API call
- Priority: Required
- Status: approved
