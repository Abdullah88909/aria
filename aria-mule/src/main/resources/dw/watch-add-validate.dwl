%dw 2.0
// 0.9.0 Monitor: check the body of POST /api/v1/watchlist: {domain (required), profile?}.
// Output: {ok: true, domain, profile} or {ok: false, message}.
output application/java
// Bring in "try".
import try from dw::Runtime
// The body's media type.
var mediaType = lower((payload.^mimeType default "") as String)
// Try to read the body.
var parsed = try(() -> payload)
// The body, only if it is an object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else null
// Tidy a domain.
fun tidyDomain(s) = ((lower(trim(s)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// The domain, or null.
var domain = if (body.domain is String) tidyDomain(body.domain as String) else null
// The profile name, or null.
var profile = if ((body.profile is String) and (not isEmpty(trim(body.profile as String)))) lower(trim(body.profile as String)) else null
---
// Only JSON.
if (not (mediaType contains "json")) {ok: false, message: "Send a JSON body with Content-Type: application/json."}
// Not an object.
else if (body == null) {ok: false, message: "Body must be a JSON object like {\"domain\": \"stripe.com\"}."}
// Domain.
else if ((domain == null) or (sizeOf(domain) > 253) or (not (domain matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/))) {ok: false, message: "Field domain must be a web domain like stripe.com."}
// Profile.
else if ((profile != null) and (not (profile matches /[a-z0-9][a-z0-9\-]{1,39}/))) {ok: false, message: "Field profile must be 2-40 lower-case letters, digits or hyphens."}
// All good.
else {ok: true, domain: domain, profile: profile}
