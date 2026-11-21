### AC-041: Edit bumps epoch and voids existing approvals
- Seller case: none
- Scenario: ARIA_Outreach__c for domain D + recipient R exists with Status__c = Approved, Epoch__c = 1
- Action: A new draft is saved for the same D + R with different subject or body (AC-040 endpoint)
- Expected: New record has Epoch__c = 2, Status__c = Draft. Existing Approved record's Status__c → Voided. No record for D + R has Status__c = Approved after the save.
- Must not: void records with Status__c = Delivered, Failed, or Replied; bump epoch if only whitespace differs in subject/body (trim both before comparing); bump epoch if only Epoch__c or metadata fields changed and subject+body+recipient are identical
- Verification: MUnit: pre-create Approved record → call save-draft → assert old = Voided, new epoch = 2
- Priority: Required
- Status: approved
