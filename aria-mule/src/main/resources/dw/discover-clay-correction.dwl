%dw 2.0
output application/java
import try from dw::Runtime
// Use only suggestions from the rejected industry field.
var body = try(() -> if (payload is Object) payload else read(payload, "application/json")).result default {}
var detail = (body.message default "") as String
var parts = (detail scan /Invalid value "([^"]+)" for field 'industry'\. Use one of: (.+)/)[0] default []
var rejected = parts[1] default ""
var suggestions = ((parts[2] default "") scan /"([^"]+)"/) map ((m) -> m[1])
// Case changes preserve the buyer's meaning. Similar industry names can mean a different market.
var exact = suggestions filter ((s) -> lower(s) == lower(rejected) and s != rejected)
var original = vars.clayQuery.used.industries default []
---
if (sizeOf(exact) == 1 and (original contains rejected))
  original map ((s) -> if (s == rejected) exact[0] else s)
else null
