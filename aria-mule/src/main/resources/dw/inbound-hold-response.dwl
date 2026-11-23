%dw 2.0
// AC-077: build the HTTP 200 response body for POST /api/v1/inbound/request after all SF writes.
// Input: vars.inboundMatchResult {match, account_id?}, vars.inboundHoldCheck {action, records_to_hold},
//        vars.inboundSave {ok, id, error} (the ARIA_Inbound_Request__c create result).
output application/java
var match  = vars.inboundMatchResult default {}
var hold   = vars.inboundHoldCheck   default {}
var save   = vars.inboundSave        default {}
---
{
    match:        (match.match        default "ambiguous") as String,
    action:       (hold.action        default "none")      as String,
    held_count:   sizeOf(hold.records_to_hold default []),
    account_id:   (match.account_id   default null),
    inbound_id:   (save.id            default null),
    correlation_id: correlationId
}
