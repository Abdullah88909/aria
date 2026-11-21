### AC-048: Allowlist blocks dispatch to any address outside two test inboxes
- Seller case: none
- Scenario: Dispatch attempted for any recipient address
- Action: `outreach-dispatch-validate.dwl` runs before any Gmail API call
- Expected: If Recipient__c is not in `outreach.testInboxes` property (comma-separated, Mule property), Mule returns HTTP 403 `{error: "RECIPIENT_NOT_ALLOWED", recipient_domain: <domain only, not full address>}`. No Gmail API call made.
- Must not: log the full recipient email address; call Gmail drafts.send; throw an uncaught exception that bypasses the check
- Verification: DataWeave test: address not in allowlist → `{ok: false, error: "RECIPIENT_NOT_ALLOWED"}`; address in allowlist → `{ok: true}`; MUnit: dispatch with unlisted address → HTTP 403, mock Gmail never called
- Priority: Required
- Status: approved
