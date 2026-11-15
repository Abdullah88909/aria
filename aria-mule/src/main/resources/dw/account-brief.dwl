%dw 2.0
// 0.8.0 account brief (MCP account_brief tool and outreach drafting): Fit (ICP score) + Timing (buying signals) + one verdict, for outside agents.
// Same rules as aria-web lib/verdict.ts, so the web app and every agent read a company the same way. No AI in this math.
// Input: vars.briefFit (icp-tool-result.dwl) and vars.briefTiming (signals-tool-result.dwl).
output application/java
// Signals that say "ready to buy now". tech_gaps and website_traffic describe stack or traffic, not timing.
var timingNames = ["funding", "hiring_surge", "news_mentions", "headcount_growth"]
// The ICP result.
var f = vars.briefFit default {}
// The signals result.
var t = vars.briefTiming default {}
// Fit: strong = tier A (or 80+ with no tier), mid = tier B (60-79), weak = C/D (<60), unknown = no score.
var fit = if (not (f.score is Number)) "unknown"
  else if (f.tier == "A") "strong"
  else if (f.tier == "B") "mid"
  else if ((f.tier == "C") or (f.tier == "D")) "weak"
  else if ((f.score as Number) >= 80) "strong"
  else if ((f.score as Number) >= 60) "mid"
  else "weak"
// Only the four timing signals.
var timingSignals = (t.signals default []) filter ((s) -> timingNames contains (s.signal default ""))
// The detected ones.
var detected = timingSignals filter ((s) -> s.status == "detected")
// Any detected signal with strength 2 or 3.
var anyStrong = not isEmpty(detected filter ((s) -> (s.strength default 0) >= 2))
// Any timing signal we simply could not check (unknown, not negative).
var anyUnknown = not isEmpty(timingSignals filter ((s) -> s.status == "not_available"))
// Timing: hot = a strong signal (2-3); unknown = nothing to read or nothing detected while some are unknown; else weak.
var timing = if ((t.clay_error != null) or isEmpty(timingSignals)) "unknown"
  // 0.9.1: hot needs one STRONG signal (strength 2-3). Several weak ones (a careers page plus being in the news) are not a reason to call now.
  else if (anyStrong) "hot"
  else if (isEmpty(detected) and anyUnknown) "unknown"
  else "weak"
// The verdict label, in the same order of checks as verdict.ts.
var label = if (fit == "unknown") "Can't score"
  else if ((fit == "strong") and (timing == "hot")) "Great fit, reach out now"
  else if ((fit == "strong") and (timing == "weak")) "Great fit, wait"
  else if ((fit == "strong") and (timing == "unknown")) "Great fit, timing unknown"
  // 0.8.1: tier B (60-79) is a good fit, not low priority.
  else if ((fit == "mid") and (timing == "hot")) "Good fit, reach out now"
  else if ((fit == "mid") and (timing == "weak")) "Good fit, wait"
  else if ((fit == "mid") and (timing == "unknown")) "Good fit, timing unknown"
  else if ((fit == "weak") and (timing == "hot")) "Weak fit, hot signals"
  else if ((fit == "weak") and (timing == "unknown")) "Weak fit, timing unknown"
  else "Low priority"
---
{
  // The domain checked.
  domain: f.domain default t.domain,
  // Company name when Clay matched it.
  company: t.company default null,
  // The one-line answer.
  verdict: {label: label, fit: fit, timing: timing},
  // Fit details: score, tier, breakdown, missing data.
  fit: {
    score: f.score default null,
    tier: f.tier default null,
    icp_name: f.icp_name default null,
    breakdown: f.breakdown default [],
    missing_data: f.missing_data default [],
    (message: f.message) if (f.message != null)
  },
  // Timing details: the four timing signals with evidence and sources.
  timing: {
    detected: detected map ((s) -> {signal: s.signal, strength: s.strength, evidence: s.evidence default null, source_url: s.source_url default null, as_of: s.as_of default null}),
    unknown: (timingSignals filter ((s) -> s.status == "not_available")) map ((s) -> s.signal)
  },
  // All six signals, for agents that want the full picture.
  signals: t.signals default [],
  // Where the evidence came from.
  sources: t.sources default [],
  // How to read it: deterministic rules, unknown is never negative.
  data_note: "Fit is a deterministic DataWeave score against the ICP; timing uses fixed rules over dated web results. not_available means unknown, not negative. Nothing is guessed."
}
