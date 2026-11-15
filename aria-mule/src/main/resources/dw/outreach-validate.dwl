%dw 2.0
// 0.8.0 Engage: check the body of POST /api/v1/outreach/draft.
// {domain (required), profile?, persona? (a job role, <= 80 chars), seller? (what you sell, <= 800 chars), tone? (concise | warm | direct)}
// Output: {ok: true, domain, profile, persona, seller, tone} or {ok: false, message}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Allowed tones.
var tones = ["concise", "warm", "direct"]
// Read the body's media type (empty if unknown).
var mediaType = lower((payload.^mimeType default "") as String)
// Try to read the body; broken JSON becomes success=false.
var parsed = try(() -> payload)
// The body, only if it is an object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else null
// Tidy a domain: trim, lower-case, drop "http(s)://", "www." and anything after the first "/".
fun tidyDomain(s) = ((lower(trim(s)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// The tidied domain, or null.
var domain = if (body.domain is String) tidyDomain(body.domain as String) else null
// Optional text field, trimmed; null when missing or blank; "?" when not text (rejected below).
fun opt(v) = if (v == null) null else if (v is String) (if (isEmpty(trim(v as String))) null else trim(v as String)) else "?"
// The optional fields.
var profile = if (opt(body.profile) == null) null else lower(opt(body.profile) as String)
var persona = opt(body.persona)
var seller = opt(body.seller)
var tone = lower(opt(body.tone) default "concise")
---
// Only JSON bodies.
if (not (mediaType contains "json")) {ok: false, message: "Send a JSON body with Content-Type: application/json."}
// Not an object.
else if (body == null) {ok: false, message: "Body must be a JSON object like {\"domain\": \"stripe.com\"}."}
// Domain missing or not a domain.
else if ((domain == null) or (not (domain matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/)) or (sizeOf(domain) > 253)) {ok: false, message: "Field domain must be a web domain like stripe.com."}
// Profile name rules (same as saved profiles).
else if ((profile != null) and (not (profile matches /[a-z0-9][a-z0-9\-]{1,39}/))) {ok: false, message: "Field profile must be 2-40 lower-case letters, digits or hyphens."}
// Persona: a short job role.
else if ((persona != null) and ((persona == "?") or (sizeOf(persona as String) > 80))) {ok: false, message: "Field persona must be a job role of at most 80 characters, like \"VP of Sales\"."}
// Seller context: short text.
else if ((seller != null) and ((seller == "?") or (sizeOf(seller as String) > 800))) {ok: false, message: "Field seller must be text of at most 800 characters describing what you sell."}
// Tone.
else if (not (tones contains tone)) {ok: false, message: "Field tone must be concise, warm or direct."}
// All good.
else {ok: true, domain: domain, profile: profile, persona: persona, seller: seller, tone: tone}
