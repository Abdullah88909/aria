%dw 2.0
// What POST /api/v1/companies/discover sends: {status, body (JSON text)}. Every error body has error, message and correlation_id.
output application/java
// The outcome of aria-discover-run.
var o = vars.discoverOutcome default {}
---
if ((o.ok default false) and (o.body is String))
  // Success: the prepared JSON text.
  {status: (o.status default 200) as Number, body: o.body}
else
  // Error: ARIA's flat error shape.
  {status: (o.status default 500) as Number, body: write({error: (o.error default "INTERNAL_ERROR") as String, message: (o.message default "Discovery failed.") as String, correlation_id: correlationId}, "application/json", {indent: false})}
