%dw 2.0
// Validates the POST /api/v1/outreach/save body (AC-040).
// Input: payload = {subject, body, domain, recipient, correlationId}
// Output: {ok: Boolean, subject?, body?, domain?, recipient?, correlationId?, message?}
output application/json
---
// Hoist recipient as String early — avoids DataWeave coercing the raw value to Boolean
// when `default` binds tighter than `contains` in this runtime version.
do {
  var r = (payload.recipient as String) default ""
  ---
  {
    ok: (payload.subject != null and sizeOf(trim(payload.subject default "")) > 0)
      and (payload.body != null and sizeOf(trim(payload.body default "")) > 0)
      and (payload.domain != null and sizeOf(trim(payload.domain default "")) > 0)
      and (payload.recipient != null and (r contains "@"))
      and (payload.correlationId != null and sizeOf(trim(payload.correlationId default "")) > 0),
    subject:       if (payload.subject != null) trim(payload.subject) else null,
    body:          if (payload.body != null) trim(payload.body) else null,
    domain:        if (payload.domain != null) lower(trim(payload.domain)) else null,
    recipient:     if (payload.recipient != null) lower(trim(payload.recipient)) else null,
    correlationId: if (payload.correlationId != null) trim(payload.correlationId) else null,
    message: if (payload.subject == null or sizeOf(trim(payload.subject default "")) == 0)
               "Field subject is required."
             else if (payload.body == null or sizeOf(trim(payload.body default "")) == 0)
               "Field body is required."
             else if (payload.domain == null or sizeOf(trim(payload.domain default "")) == 0)
               "Field domain is required."
             else if (payload.recipient == null or not (r contains "@"))
               "Field recipient must be a valid email address."
             else if (payload.correlationId == null or sizeOf(trim(payload.correlationId default "")) == 0)
               "Field correlationId is required."
             else null
  }
}
