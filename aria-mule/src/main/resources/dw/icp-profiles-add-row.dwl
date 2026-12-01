%dw 2.0
// Add one saved profile's summary to the list (vars.savedList), or keep the list as is if it was unreadable.
output application/java
// The list so far (empty at the start).
var soFar = (vars.savedList default []) as Array
---
// Only add a row when the saved profile could be read back.
if (vars.storedIcp == null) soFar
// Name from the key; name, version and time from the saved profile.
else soFar ++ [{needs_buyer_review: (vars.storedIcp.icp.intent == null or vars.storedIcp.icp.coverage == null), buyer_summary: vars.storedIcp.icp.intent.buyer, name: vars.profileKey, icp_name: vars.storedIcp.icp.name default null, icp_version: vars.storedIcp.icp.version default null, saved_at: vars.storedIcp.saved_at default null}]
