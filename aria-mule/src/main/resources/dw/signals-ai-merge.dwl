%dw 2.0
// 0.8.1 AI signal reader, step 4: combine the fixed rules (signals-detect.dwl) with the AI findings Mule verified.
// A verified finding can only RAISE a signal (rules stay as the floor and the fallback). Every signal says which method decided it.
// Strengths stay deterministic: funding <= 90 days = 3, <= 365 = 2; hiring = 1 per verified page (max 3); events (<= 90 days): 1 = 2, 2+ = 3.
// Input: vars.signalResult (rules), vars.aiVerified ({ok, verified, rejected}) or null, vars.aiStatus (used | failed | off).
output application/java
// Cut evidence to 200 characters.
fun cut(t) = do { var s = (t default "") as String --- if (sizeOf(s) > 200) s[0 to 199] else s }
// Verified findings by type, newest first.
var v = vars.aiVerified.verified default []
fun ofType(t) = (v filter ((f) -> f."type" == t)) orderBy ((f) -> f.age_days default 9999)
var fund = ofType("funding")
var hire = ofType("hiring")
var events = ofType("event")
// The rule for AI-decided signals.
var aiRule = "AI read the dated web results and quoted the exact sentence; Mule verified the quote word for word in the source and checked the date window before DataWeave set the strength."
// What the AI reading would give for each signal (null = nothing verified).
var aiFunding = if (isEmpty(fund)) null else {signal: "funding", status: "detected", strength: if ((fund[0].age_days default 999) <= 90) 3 else 2, evidence: cut(fund[0].quote), source_url: fund[0].url, as_of: fund[0].date, rule: aiRule, method: "ai_verified", quote: fund[0].quote, amount: fund[0].amount}
var aiHiring = if (isEmpty(hire)) null else {signal: "hiring_surge", status: "detected", strength: min([3, sizeOf(hire)]), evidence: cut((sizeOf(hire) as String) ++ " verified hiring source(s): " ++ (hire[0].quote as String)), source_url: hire[0].url, as_of: hire[0].date, rule: aiRule, method: "ai_verified", quote: hire[0].quote}
var aiNews = if (isEmpty(events)) null else {signal: "news_mentions", status: "detected", strength: if (sizeOf(events) >= 2) 3 else 2, evidence: cut((sizeOf(events) as String) ++ " verified business event(s): " ++ (events[0].quote as String)), source_url: events[0].url, as_of: events[0].date, rule: aiRule, method: "ai_verified", quote: events[0].quote}
// Pick the AI version only when it is stronger than the rules.
fun pick(rule, ai) = if ((ai != null) and ((ai.strength default 0) > (rule.strength default 0))) ai else (rule ++ {method: "rules"})
// The merged six, same order as before.
var all = (vars.signalResult.signals default []) map ((x) ->
  if (x.signal == "funding") pick(x, aiFunding)
  else if (x.signal == "hiring_surge") pick(x, aiHiring)
  else if (x.signal == "news_mentions") pick(x, aiNews)
  else x ++ {method: "rules"})
// Detected, strongest first.
var detected = (all map ((x, i) -> x ++ {i: i})) filter ((x) -> x.status == "detected") orderBy ((x) -> (-(x.strength) * 10) + x.i)
---
{
  // The six signals, each with method rules | ai_verified.
  signals: all,
  // Same summary shape as signals-detect.dwl.
  summary: {
    detected_count: sizeOf(detected),
    total_strength: sum(all map ((x) -> x.strength)),
    top_signals: (detected map ((x) -> x.signal)) filter ((n, i) -> i < 3)
  },
  // The audit trail of the AI reading.
  ai_reader: {
    status: vars.aiStatus default "off",
    // Why it failed (short code, never data or keys), when it did.
    (reason: vars.aiFailReason) if (vars.aiFailReason != null),
    verified: sizeOf(v),
    rejected: vars.aiVerified.rejected default []
  }
}
