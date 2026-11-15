%dw 2.0
// 0.8.0 Engage guardrail: deterministic checks on the AI's draft. The AI writes; DataWeave decides whether it may be shown.
// Input: vars.reply.text (the model's answer), vars.outreachEvidence, vars.outreachRequest.
// Output: {ok, errors: [...], draft?: {subject, body}, claims, roles_to_target, checks: {...}}.
output application/java
// Bring in "try".
import try from dw::Runtime
// Bring in take (the first n items, safe when the list is shorter).
import take from dw::core::Arrays
// The raw answer text.
var raw = (vars.reply.text default "") as String
// Cut out the JSON object: from the first { to the last } (tolerates code fences or a stray sentence).
var start = (raw find "{")[0] default -1
var ends = raw find "}"
var stop = if (isEmpty(ends)) -1 else ends[-1]
var jsonText = if ((start >= 0) and (stop > start)) raw[start to stop] else ""
// Parse it; failure becomes null.
var parsed = try(() -> read(jsonText, "application/json"))
var d = if (parsed.success and (parsed.result is Object)) parsed.result else null
// The evidence ids Mule handed out.
var ids = (vars.outreachEvidence default []) map ((e) -> e.id)
// All text the email may take numbers from: evidence, seller description, persona.
var allowedText = (((vars.outreachEvidence default []) map ((e) -> (e.text default "") ++ " " ++ (e.as_of default ""))) joinBy " ") ++ " " ++ ((vars.outreachRequest.seller default "") as String) ++ " " ++ ((vars.outreachRequest.persona default "") as String)
// Numbers without separators, for comparing "1,200" with "1200".
var allowedDigits = allowedText replace /,/ with ""
// The draft fields.
var subject = if (d.subject is String) trim(d.subject as String) else ""
var body = if (d.body is String) trim(d.body as String) else ""
var claims = if (d.claims is Array) (d.claims filter ((c) -> c is Object)) else []
var roles = if (d.roles_to_target is Array) (d.roles_to_target filter ((x) -> (x is Object) and (x.role is String))) else []
// Word count of the body.
var words = sizeOf((body splitBy /\s+/) filter ((w) -> not isEmpty(w)))
// Numbers in the subject and body ("15-minute" style meeting lengths are allowed and removed first).
var textForNumbers = (subject ++ " " ++ body) replace /\b\d{1,2}\s*-?\s*(minute|minutes|min|mins)\b/ with " "
var numbers = (textForNumbers scan /\d[\d,\.]*\d|\d/) map ((m) -> (m[0] replace /,/ with ""))
// Numbers that appear nowhere in the allowed text.
var inventedNumbers = (numbers filter ((n) -> not (allowedDigits contains n))) distinctBy ((n) -> n)
// Square-bracket placeholders or unknown {{...}} placeholders.
var badPlaceholders = ((body ++ " " ++ subject) scan /\[[^\]]{1,60}\]|\{\{(?!first_name\}\}|sender_name\}\})[^}]{0,40}\}\}/) map ((m) -> m[0])
// Claims whose evidence list is empty or names an id Mule never gave out.
fun evOf(c) = if (c.evidence is Array) (c.evidence filter ((x) -> x is String)) else []
var unbacked = claims filter ((c) -> isEmpty(evOf(c)) or (not isEmpty(evOf(c) filter ((x) -> not (ids contains x)))))
// Every problem, in plain words (sent back to the AI on the retry, and to the user if it still fails).
var errors = (if (d == null) ["Answer was not a JSON object in the requested layout."] else [])
  ++ (if ((d != null) and ((sizeOf(subject) < 3) or (sizeOf(subject) > 90))) ["subject must be 3-90 characters."] else [])
  ++ (if ((d != null) and ((words < 40) or (words > 180))) ["body must be 40-180 words (aim for 60-140; it had " ++ (words as String) ++ ")."] else [])
  ++ (if ((d != null) and isEmpty(claims)) ["claims must list every statement about the prospect with its evidence ids."] else [])
  ++ (if (not isEmpty(unbacked)) ["these claims cite no valid evidence id: " ++ ((unbacked map ((c) -> (c.text default "?") as String)) joinBy " | ")] else [])
  ++ (if (not isEmpty(inventedNumbers)) ["these numbers are not in the evidence or seller description: " ++ (inventedNumbers joinBy ", ")] else [])
  ++ (if (not isEmpty(badPlaceholders)) ["only {{first_name}} and {{sender_name}} placeholders are allowed, found: " ++ (badPlaceholders joinBy ", ")] else [])
---
{
  // Passed every check.
  ok: isEmpty(errors),
  // The problems (empty when ok).
  errors: errors,
  // What each check found, for the UI's "guardrail" panel.
  checks: {
    json_layout: d != null,
    every_claim_cited: (d != null) and (not isEmpty(claims)) and isEmpty(unbacked),
    no_invented_numbers: isEmpty(inventedNumbers),
    no_unfilled_placeholders: isEmpty(badPlaceholders),
    length_ok: (words >= 40) and (words <= 180) and (sizeOf(subject) >= 3) and (sizeOf(subject) <= 90)
  },
  // The draft (only meaningful when ok).
  draft: {subject: subject, body: body},
  // Claims with their evidence ids.
  claims: claims map ((c) -> {text: (c.text default "") as String, evidence: evOf(c)}),
  // Up to 3 suggested roles (AI suggestions, labelled as such in the response).
  roles_to_target: take(roles, 3) map ((x) -> {role: x.role as String, why: (x.why default "") as String, evidence: evOf(x) filter ((i) -> ids contains i)})
}
