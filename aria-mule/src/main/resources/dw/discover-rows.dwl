%dw 2.0
// The ranked rows as a clean list (0.7.1: every field guarded, so the reply step never meets a null it cannot handle).
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// A number or null.
fun numOrNull(v) = if (v is Number) v else (try(() -> v as Number).result default null)
// Text or null.
fun textOrNull(v) = if (v is String) v else if (v == null) null else (try(() -> v as String).result default null)
---
((vars.discoverRanked.eligible default vars.discoverRanked.rows default []) filter ((r) -> (r is Object) and (r.domain is String))) map ((r) -> {
  // Domain (always text here).
  qualification: r.qualification,
  breakdown: r.breakdown,
  (observations: r.observations) if (r.observations is Array),
  data_coverage: r.data_coverage,
  domain: r.domain as String,
  // Company name or null.
  company: textOrNull(r.company),
  // ICP score or null.
  score: numOrNull(r.score),
  // Tier or null.
  tier: textOrNull(r.tier),
  // Signal names (text only).
  top_signals: (if (r.top_signals is Array) r.top_signals else []) filter ((x) -> x is String),
  // Total signal strength.
  signal_strength: numOrNull(r.signal_strength) default 0,
  // Why signals did or did not run.
  signals_status: textOrNull(r.signals_status) default "unknown",
  // ICP fields with no data.
  missing_data: (if (r.missing_data is Array) r.missing_data else []) filter ((x) -> x is String),
  // Facts for the AI why line.
  facts: if (r.facts is Object) r.facts else {}
})
