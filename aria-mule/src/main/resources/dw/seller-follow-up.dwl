%dw 2.0
import first from dw::core::Strings
output application/java
import try from dw::Runtime
var raw = ((payload.content default []) filter ((b) -> b."type" == "text"))[0].text
var plan = try(() -> read(raw, "application/json")).result default {}
// A follow-up is search text only. The adapter owns the host, company domain and result limit.
---
if (plan.follow_up is String and !isEmpty(trim(plan.follow_up))) first(trim(plan.follow_up), 250) else null
