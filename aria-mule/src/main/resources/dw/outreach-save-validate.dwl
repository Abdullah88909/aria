%dw 2.0
// Validates the POST /api/v1/outreach/save body (AC-040).
// Input: payload = {subject, body, domain, recipient?, draftOnly?, correlationId, sfUserId}
// Output: {ok: Boolean, subject?, body?, domain?, recipient?, correlationId?, sfUserId?, message?}
// sfUserId is the Salesforce User Id of the rep whose Gmail draft will be created (Phase 4b).
output application/json
---
// Hoist recipient as String early — avoids DataWeave coercing the raw value to Boolean
// when `default` binds tighter than `contains` in this runtime version.
do {
  var r = (payload.recipient as String) default ""
  var subject = payload.subject default ""
  var draftOnly = payload.draftOnly == true
  var recipientValid = r matches /^[^\s@<>,;']+@[^\s@<>,;']+\.[^\s@<>,;']+$/
  var recipientOk = if (draftOnly) (isEmpty(trim(r)) or recipientValid) else recipientValid
  var safeHeaders = (subject is String) and not (subject contains "\r") and not (subject contains "\n") and recipientOk
  var uid = trim((payload.sfUserId as String) default "")
  ---
  {
    ok: safeHeaders and (payload.subject != null and sizeOf(trim(payload.subject default "")) > 0)
      and (payload.body != null and sizeOf(trim(payload.body default "")) > 0)
      and (payload.domain != null and sizeOf(trim(payload.domain default "")) > 0)
      and recipientOk
      and (payload.correlationId != null and sizeOf(trim(payload.correlationId default "")) > 0)
      and (sizeOf(uid) > 0),
    subject:       if (payload.subject != null) trim(payload.subject) else null,
    body:          if (payload.body != null) trim(payload.body) else null,
    domain:        if (payload.domain != null) lower(trim(payload.domain)) else null,
    recipient:     if (not isEmpty(trim(r))) lower(trim(r)) else null,
    draftOnly: draftOnly,
    correlationId: if (payload.correlationId != null) trim(payload.correlationId) else null,
    sfUserId:      uid,
    message: if (payload.subject == null or sizeOf(trim(payload.subject default "")) == 0)
               "Field subject is required."
             else if (payload.body == null or sizeOf(trim(payload.body default "")) == 0)
               "Field body is required."
             else if (payload.domain == null or sizeOf(trim(payload.domain default "")) == 0)
               "Field domain is required."
             else if (not recipientOk)
               "Field recipient must be a valid email address."
             else if (payload.correlationId == null or sizeOf(trim(payload.correlationId default "")) == 0)
               "Field correlationId is required."
             else if (sizeOf(uid) == 0)
               "Field sfUserId is required."
             else if (not safeHeaders) "Use a single recipient and a single-line subject."
             else null
  }
}
