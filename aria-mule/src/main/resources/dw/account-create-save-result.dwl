%dw 2.0
// AC-064/065: build the HTTP reply for POST /api/v1/account/create after the Salesforce save attempt.
// Reads the SF connector result from payload directly (same pattern as crm-save-result.dwl).
// AC-064 success: 200 {action, account_id, url, correlation_id}.
// AC-065 save failed: 502 {error:"SALESFORCE_SAVE_FAILED", message, correlation_id}.
// Input: payload = SF connector result, vars.accountCreateRecords {accountAction, existingId}, vars.sfBaseUrl.
output application/java
// First item from the connector's items array, or the payload itself (connector shape varies).
var item = (payload.items default [])[0] default {}
// Was the save accepted?
var ok = (item.successful default payload.successful default false) as Boolean
// Record id: connector returns it on create; on update fall back to the existingId we already had.
var accountId = (item.id default vars.accountCreateRecords.existingId default null) as String default null
// First Salesforce error message, if any (safe to surface: describes the record, not our credentials).
var sfError = ((item.errors default [])[0].message default null)
// Salesforce instance URL: sfBaseUrl with trailing slashes cleaned up.
var base = (vars.sfBaseUrl default "") replace /\/+$/ with ""
// Full record URL.
var url = if (accountId != null) (base ++ "/" ++ accountId) else null
---
if (ok and (accountId != null))
  // AC-064: successful save.
  {status: 200, body: write({
    action:       (vars.accountCreateRecords.accountAction default "created") as String,
    account_id:   accountId,
    url:          url,
    correlation_id: correlationId
  }, "application/json", {indent: false})}
else
  // AC-065: Salesforce rejected the record (successful: false).
  {status: 502, body: write({
    error:          "SALESFORCE_SAVE_FAILED",
    message:        (sfError default "Salesforce did not accept the record.") as String,
    correlation_id: correlationId
  }, "application/json", {indent: false})}
