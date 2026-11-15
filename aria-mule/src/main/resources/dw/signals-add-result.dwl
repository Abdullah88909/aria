%dw 2.0
// Add one domain's buying-signal row to vars.signalRows, from vars.account (with signals).
output application/java
// The account context.
var a = vars.account
// The signal result {signals, summary}.
var sr = a.signals default {}
// This domain's row.
var row = {
  // The domain.
  domain: a.domain,
  // Company name from Clay when it matched this domain exactly, else null.
  company: if (a.profile.found default false) (a.profile.name default null) else null,
  // The six signals.
  signals: sr.signals default [],
  // {detected_count, total_strength, top_signals}.
  summary: sr.summary default {detected_count: 0, total_strength: 0, top_signals: []},
  // 0.8.1: the AI reader's audit trail {status, verified, rejected}, when it ran.
  (ai_reader: sr.ai_reader) if (sr.ai_reader != null),
  // Clay problems for this domain (signals still use web search).
  (clay_error: a.error) if (a.error != null),
  // Clay returned a different company (signals then search by domain only).
  (match_warning: a.profile.match_warning) if (a.profile.match_warning != null),
  // Skipped for time (no signals run).
  (error: {code: "SKIPPED_TIME_BUDGET", reason: "time_budget"}) if (vars.signalsSkipped default false)
}
---
// The old list plus this row.
(vars.signalRows default []) ++ [row]
