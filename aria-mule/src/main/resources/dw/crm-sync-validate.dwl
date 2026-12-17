%dw 2.0
// 0.8.0 Sync: check the body of POST /api/v1/crm/sync.
// {domain (required), profile?, outreach?: {subject (<= 255), body (<= 5000)}}: the outreach is the email a person APPROVED in the app.
// Output: {ok: true, domain, profile, outreach} or {ok: false, message}.
output application/java
// Bring in "try".
import try from dw::Runtime
// Read the body's media type (empty if unknown).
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
// The approved outreach, if sent.
var o = body.outreach
// Its fields.
var subject = if (o.subject is String) trim(o.subject as String) else null
var text = if (o.body is String) trim(o.body as String) else null
// Only accept a minimally complete, selected provider person; never infer their identity here.
var p = o.person default null
var person = if (p is Object and p.name is String and p.title is String and p.id is String and (p.id matches /^[A-Za-z0-9]+$/)) {
  id: p.id,
  name: trim(p.name),
  first_name: if (p.first_name is String) trim(p.first_name) else trim((p.name splitBy " ")[0]),
  title: trim(p.title),
  email: if (p.email is String and (trim(p.email) matches /^[^\s@<>,;']+@[^\s@<>,;']+\.[^\s@<>,;']+$/)) lower(trim(p.email)) else null
} else null
---
// Only JSON.
if (not (mediaType contains "json")) {ok: false, message: "Send a JSON body with Content-Type: application/json."}
// Not an object.
else if (body == null) {ok: false, message: "Body must be a JSON object like {\"domain\": \"stripe.com\"}."}
// Domain.
else if ((domain == null) or (not (domain matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/))) {ok: false, message: "Field domain must be a web domain like stripe.com."}
// Profile.
else if ((profile != null) and (not (profile matches /[a-z0-9][a-z0-9\-]{1,39}/))) {ok: false, message: "Field profile must be 2-40 lower-case letters, digits or hyphens."}
// Outreach shape.
else if ((o != null) and ((subject == null) or (text == null) or isEmpty(subject) or isEmpty(text))) {ok: false, message: "Field outreach must be {\"subject\": \"...\", \"body\": \"...\"} (the approved email)."}
// Outreach size.
else if ((o != null) and ((sizeOf(subject as String) > 255) or (sizeOf(text as String) > 5000))) {ok: false, message: "outreach.subject must be at most 255 characters and outreach.body at most 5000."}
// All good.
else if (body.assessmentKey != null and not ((body.assessmentKey is String) and (body.assessmentKey matches /discover-[a-fA-F0-9]{40}/))) {ok:false,message:"Invalid discovery reference."}
else {ok: true, domain: domain, profile: profile, assessmentKey:body.assessmentKey default null, expectedScore:body.expectedScore default null, expectedTier:body.expectedTier default null, outreach: if (o != null) {subject: subject, body: text, person: person} else null}
