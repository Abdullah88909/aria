%dw 2.0
output application/java
// Count an incoming message from the chosen recipient in this specific thread.
var row = vars.deliveredRecord
fun sender(m) = lower(trim((((m.payload.headers default []) filter ((h) -> lower(h.name default "") == "from"))[0].value default "") as String))
fun mailbox(v) = if (v contains "<") (v match /.*<([^<>]+)>\s*$/)[1] default "" else v
var matches = (payload.messages default []) filter ((m) -> m.id != row.Provider_Message_Id__c and (not ((m.labelIds default []) contains "SENT")) and mailbox(sender(m)) == lower(row.Recipient__c default ""))
---
if (payload.id != row.Thread_Id__c or isEmpty(matches)) null else {Id:row.Id,Status__c:"Replied",Replied_At__c:now(),Reply_Snippet__c:(matches[-1].snippet default "")[0 to 279]}
