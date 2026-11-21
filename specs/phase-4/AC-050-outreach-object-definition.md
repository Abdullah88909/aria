### AC-050: ARIA_Outreach__c object definition
- Seller case: none
- Scenario: Phase 4 Mule flows and LWC reference ARIA_Outreach__c
- Action: Salesforce DX deploys the object metadata from `aria-sf/`
- Expected: Object ARIA_Outreach__c exists with these fields: `Status__c` (Picklist: Draft, Approved, Claimed, Dispatching, Delivered, Failed, Unknown, Replied, Voided; required), `Draft_Text__c` (LongTextArea, 32768), `Subject__c` (Text 255), `Draft_Hash__c` (Text 64), `Epoch__c` (Number 18,0), `Approval_Hash__c` (Text 64), `Approval_Epoch__c` (Number 18,0), `Approved_By__c` (Lookup: User), `Approved_At__c` (DateTime), `Domain__c` (Text 253), `Recipient__c` (Email), `Correlation_Id__c` (Text 255, ExternalId), `Provider_Message_Id__c` (Text 255), `Thread_Id__c` (Text 255), `Dispatching_At__c` (DateTime), `Delivered_At__c` (DateTime), `Provider_Error__c` (Text 255), `Replied_At__c` (DateTime), `Reply_Snippet__c` (LongTextArea 1000). Permission set `ARIA_Outreach_User` grants Read+Edit on the object to the rep profile.
- Must not: use a master-detail relationship to Account at this stage (lookup only, to stay flexible); mark any field unique except Correlation_Id__c
- Verification: `sf org list metadata -m CustomObject` shows ARIA_Outreach__c; Apex test: insert a record with Status__c = Draft, assert all required fields saved correctly
- Priority: Required
- Status: approved
