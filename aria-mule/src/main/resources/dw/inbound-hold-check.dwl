%dw 2.0
// AC-070–073: classify outreach records for the inbound crossover.
// Draft/Approved → hold; Claimed/Dispatching/Delivered → inbound_after_outbound;
// Voided/Replied/Failed/Unknown → ignored.
// "hold" wins over "inbound_after_outbound" when both kinds exist.
// Input: vars.outreachRecords (list of ARIA_Outreach__c rows with Id and Status__c).
// Output: {action, records_to_hold: [{id, status}], records_after_send: [{id, status}]}.
output application/java
// Statuses that mean the email has not left yet — hold these.
var HOLDABLE = ["Draft", "Approved"]
// Statuses that mean the email is in-flight or delivered — label timeline, do not hold.
var AFTER_SEND = ["Claimed", "Dispatching", "Delivered"]
var records = vars.outreachRecords default []
var toHold = records
    filter ((r) -> (HOLDABLE indexOf (r.Status__c default "")) > -1)
    map ((r) -> {id: r.Id, status: r.Status__c})
var afterSend = records
    filter ((r) -> (AFTER_SEND indexOf (r.Status__c default "")) > -1)
    map ((r) -> {id: r.Id, status: r.Status__c})
// "hold" wins: if any record is holdable, the action is "hold" regardless of after-send records.
var action = if (sizeOf(toHold) > 0) "hold"
    else if (sizeOf(afterSend) > 0) "inbound_after_outbound"
    else "none"
---
{action: action, records_to_hold: toHold, records_after_send: afterSend}
