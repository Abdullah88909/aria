%dw 2.0
// 0.9.0 Monitor: put this run's alerts (vars.runAlerts) at the top of the stored feed (vars.storedFeed, JSON text) and keep the newest 50.
output application/java
// Bring in "try" and "take".
import try from dw::Runtime
import take from dw::core::Arrays
// The old feed.
var text = if (vars.storedFeed is String) vars.storedFeed as String else ""
var old = if (isEmpty(text)) [] else (try(() -> read(text, "application/json")).result default [])
---
// Newest first, capped.
write(take((vars.runAlerts default []) ++ (if (old is Array) old else []), 50), "application/json", {indent: false})
