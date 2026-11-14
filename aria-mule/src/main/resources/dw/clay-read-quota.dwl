%dw 2.0
// Read Clay's quota counters from a "run the search" reply (not secret): {limit, used, remaining, resets_at} or null.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Read the body: JSON is used directly; text or bytes are parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
// The quota block, only if it is an object.
var q = if (parsed.success and (parsed.result is Object) and (parsed.result.period_quota is Object)) parsed.result.period_quota else null
---
// Keep only the four numbers/dates we expect, or null.
if (q == null) null else {limit: q.limit default null, used: q.used default null, remaining: q.remaining default null, resets_at: q.resets_at default null}
