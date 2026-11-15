%dw 2.0
// 0.9.0 Monitor: turn one stored watchlist value (JSON text in vars.storedWatch) back into {domain, profile, added_at, last}, or null.
output application/java
// Bring in "try".
import try from dw::Runtime
// The stored text.
var text = if (vars.storedWatch is String) vars.storedWatch as String else ""
// Parse it; anything unreadable becomes null.
var parsed = if (isEmpty(text)) null else (try(() -> read(text, "application/json")).result default null)
---
// Only a real entry counts.
if ((parsed is Object) and (parsed.domain is String)) parsed else null
