%dw 2.0
// AC-146: build one Salesforce Task record for a monitor alert.
// Input: vars.monitorAlert {type, account, domain, message, evidence}, vars.monitorAccountOwnerId
// Output: Task map ready for salesforce:create
output application/java

var alert = vars.monitorAlert default {}
var message = (alert.message default "ARIA monitor alert") as String
// Subject is capped at 255 chars per Salesforce Task field limit.
var subject = if (sizeOf(message) > 255) message[0 to 254] else message
var evidence = (alert.evidence default "") as String
var ownerId  = if (vars.monitorAccountOwnerId is String and sizeOf(vars.monitorAccountOwnerId) > 0)
  vars.monitorAccountOwnerId else null

// ActivityDate = today + 1 business day (skip Saturday/Sunday).
var today = now() as Date
var dayName = today as String {format: "EEEE"}
// Friday -> +3 days (Monday); Saturday -> +2 days (Monday); any other day -> +1 day.
var activityDate = do {
  var nextDate = if (dayName == "Friday") today + |P3D|
                 else if (dayName == "Saturday") today + |P2D|
                 else today + |P1D|
  ---
  nextDate as String {format: "yyyy-MM-dd"}
}
---
{
  Subject:       subject,
  Description:   evidence,
  ActivityDate:  activityDate,
  Status:        "Not Started",
  Priority:      "Normal",
  OwnerId:       ownerId
}
