%dw 2.0
// AC-068: extract and validate the inbound request body for POST /api/v1/inbound/request.
// Extracts the sender domain from sender_email (everything after @, lower-cased).
// Input: payload {sender_email, message, received_at}.
// Output: {ok:true, domain, sender_email, message, received_at} or {ok:false, message}.
output application/java
import try from dw::Runtime
var mediaType = lower((payload.^mimeType default "") as String)
var parsed = try(() -> payload)
var body = if (parsed.success and (parsed.result is Object)) parsed.result else null
// Trim the email field.
var rawEmail = if (body.sender_email is String) trim(body.sender_email as String) else null
// Split on @: local part is [0], domain part is [1].
var parts = if (rawEmail != null) (rawEmail splitBy "@") else []
// Local part (everything before the last @).
var local = if (sizeOf(parts) >= 2) trim(parts[0] default "") else ""
// Domain part (everything after the last @) — lower-cased.
var domain = if (sizeOf(parts) >= 2) lower(trim(parts[-1] default "")) else ""
---
if (not (mediaType contains "json"))
    {ok: false, message: "Send a JSON body with Content-Type: application/json."}
else if (body == null)
    {ok: false, message: "Body must be a JSON object."}
else if (rawEmail == null or isEmpty(rawEmail))
    {ok: false, message: "Field sender_email is required."}
// Must contain exactly one @ with a non-blank local part and a non-blank domain part.
else if (isEmpty(local) or isEmpty(domain))
    {ok: false, message: "Field sender_email must be a valid email address."}
else if (not (domain contains "."))
    {ok: false, message: "Field sender_email must be a valid email address."}
else if (body.received_at == null or (body.received_at is String and isEmpty(trim(body.received_at as String))))
    {ok: false, message: "Field received_at is required."}
else {
    ok: true,
    domain: domain,
    sender_email: rawEmail,
    message: (body.message default null),
    received_at: (body.received_at as String)
}
