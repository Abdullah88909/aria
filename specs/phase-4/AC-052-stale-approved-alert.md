### AC-052: Stale Approved draft alert (no auto-send)
- Seller case: none
- Scenario: An ARIA_Outreach__c record has Status__c = Approved with Approved_At__c more than `outreach.approvedTtlHours` hours ago (default 24, Mule property) and has never been dispatched
- Action: Salesforce Scheduled Flow runs hourly
- Expected: Flow creates a Salesforce Task on the related Account (Subject = "ARIA: Approved draft not sent — [Domain__c]", Status = Not Started, Priority = High, OwnerId = Approved_By__c). The LWC evidence panel shows a yellow "Pending send" banner for any Approved record older than the TTL. One Task per unsent record maximum (no duplicates on repeat runs).
- Must not: call the dispatch endpoint or send any email; create a Task if one already exists for this record with Status = Not Started; alert on records in any status other than Approved
- Verification: Apex test: pre-create Approved record with Approved_At__c = now − 25h → run flow → one Task created, Owner = approving rep; run flow again → still one Task (no duplicate); Approved_At__c = now − 1h → no Task created
- Priority: Should
- Status: approved
