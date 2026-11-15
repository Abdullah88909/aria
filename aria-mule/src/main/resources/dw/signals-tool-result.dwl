%dw 2.0
// What the buying_signals tool gives the AI: the six signals, the summary, key facts, and sources to cite.
output application/java
// The account context (with signals).
var a = vars.account
// The signal result.
var sr = a.signals default {}
---
{
  // The domain.
  domain: a.domain,
  // Company name from Clay when it matched exactly, else null.
  company: if (a.profile.found default false) (a.profile.name default null) else null,
  // The six signals with status, strength, evidence, source_url, as_of and rule.
  signals: sr.signals default [],
  // {detected_count, total_strength, top_signals}.
  summary: sr.summary default {},
  // 0.8.1: which signals the AI read (quotes verified by Mule) and what it threw out.
  (ai_reader: sr.ai_reader) if (sr.ai_reader != null),
  // Clay problems, if any.
  (clay_error: a.error) if (a.error != null),
  // Clay returned a different company, if so.
  (match_warning: a.profile.match_warning) if (a.profile.match_warning != null),
  // How to read the result.
  data_note: "Fixed keyword/date rules over web results and Clay data, raised only by AI findings whose exact quotes Mule verified in the source (method ai_verified). not_available = unknown, not negative. Data can be incomplete or out of date.",
  // Web addresses behind detected signals (for the sources list).
  sources: ((sr.signals default []) map ((x) -> x.source_url) filter ((u) -> u is String)) distinctBy ((u) -> u)
}
