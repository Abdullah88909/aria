%dw 2.0
// Turn a saved profile (JSON text from the profile store) back into {icp, saved_at}; anything odd becomes null.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The saved text, or empty.
var text = if (vars.storedProfile is String) vars.storedProfile as String else ""
// Parse it.
var parsed = if (isEmpty(text)) null else (try(() -> read(text, "application/json")).result default null)
---
// Use it only if it holds an ICP with criteria.
if ((parsed is Object) and (parsed.icp is Object) and (parsed.icp.criteria is Array)) parsed else null
