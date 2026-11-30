%dw 2.0
// 0.8.1 AI signal reader, step 3: Mule audits the AI. A finding counts ONLY if:
// - it names a result Mule handed out, with an allowed type;
// - its quote appears word for word (case and spacing ignored) in that result's title or snippet;
// - funding: the company is not public, the result is <= 365 days old, and any amount appears in the quote;
// - event: the result is dated and <= 90 days old.
// Input: vars.signalsAiReply.text, vars.aiCandidates. Output: {ok, verified: [...], rejected: [{result, reason}]}.
output application/java
// Bring in "try".
import try from dw::Runtime
// Normalise text for comparing quotes: lower case, one space between words, straight quotes.
fun norm(t) = trim(((lower((t default "") as String) replace /[\u2018\u2019]/ with "'") replace /[\u201c\u201d]/ with "\"") replace /\s+/ with " ")
// Cut out the JSON object.
var raw = (vars.signalsAiReply.text default "") as String
var start = (raw find "{")[0] default -1
var ends = raw find "}"
var stop = if (isEmpty(ends)) -1 else ends[-1]
var parsed = if ((start >= 0) and (stop > start)) try(() -> read(raw[start to stop], "application/json")) else {success: false}
var findings = if (parsed.success and (parsed.result.findings is Array)) (parsed.result.findings filter ((f) -> f is Object)) else []
// The candidates by id.
var byId = (vars.aiCandidates.items default []) reduce ((r, acc = {}) -> acc ++ {(r.id): r})
// Allowed types.
var types = ["funding", "hiring", "event"]
// Why one finding fails, or null if it passes.
fun problem(f) = do {
  var r = byId[(f.result default "") as String]
  var q = norm(f.quote)
  var src = norm(((r.title default "") as String) ++ " " ++ ((r.snippet default "") as String))
  var amt = if (f.amount is String) norm(f.amount) else ""
  ---
  if (r == null) "unknown result id"
  else if (not (types contains ((f."type" default "") as String))) "unknown type"
  else if ((sizeOf(q) < 12) or (sizeOf(q) > 220)) "quote too short or too long"
  else if (not (src contains q)) "quote not found word for word in the source"
  else if ((f."type" == "funding") and (vars.aiCandidates.isPublic default false)) "public company: private funding does not apply"
  else if ((f."type" == "funding") and ((r.age_days == null) or (r.age_days > 365))) "funding result undated or older than 365 days"
  else if ((f."type" == "funding") and (not isEmpty(amt)) and (amt != "null") and (not (q contains (amt replace /^\$/ with "")))) "amount not in the quote"
  else if ((f."type" == "event") and ((r.age_days == null) or (r.age_days > 90))) "event undated or older than 90 days"
  else null
}
// One finding per result (the first).
var unique = findings distinctBy ((f) -> f.result)
---
{
  // The AI answered in the requested layout.
  ok: parsed.success default false,
  // Findings that passed every check, with the source attached by Mule.
  verified: (unique filter ((f) -> problem(f) == null)) map ((f) -> do {
    var r = byId[f.result as String]
    ---
    {result: f.result, "type": f."type", quote: trim(f.quote as String), amount: if ((f.amount is String) and (lower(f.amount as String) != "null")) f.amount else null, url: r.url, date: r.date, age_days: r.age_days, search: r.search}
  }),
  // What was thrown out, and why (for the audit trail).
  rejected: (unique filter ((f) -> problem(f) != null)) map ((f) -> {result: f.result default null, "type": f."type" default null, reason: problem(f)})
}
