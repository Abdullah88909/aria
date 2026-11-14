%dw 2.0
// One company's row after scoring (inside the parallel loop): what the reply and the ranking need (0.7.1: nulls guarded).
// Reads vars.candidate, vars.icpScore, vars.signalResult (or null) and vars.signalPlan.
output application/java
// The company.
var c = vars.candidate default {}
// Signal results, or null.
var sr = vars.signalResult
// The signals summary, or {}.
var sum = if ((sr is Object) and (sr.summary is Object)) sr.summary else {}
---
{
  // The company's domain.
  domain: c.domain default null,
  // Company name.
  company: c.name default null,
  // ICP score 0-100, or null when it could not be scored.
  score: if (vars.icpScore.score is Number) vars.icpScore.score else null,
  // Tier A-D, or null.
  tier: if (vars.icpScore.tier is String) vars.icpScore.tier else null,
  // Up to 3 detected signal names, or [].
  top_signals: (if (sum.top_signals is Array) sum.top_signals else []) filter ((x) -> x is String),
  // Total signal strength (for ranking ties), 0 when none.
  signal_strength: if (sum.total_strength is Number) sum.total_strength else 0,
  // Why signals did or did not run (ran, error, mock_provider, not_configured, skipped_limit).
  signals_status: (vars.signalsStatus default vars.signalPlan.status default "unknown") as String,
  // ICP fields with no data.
  missing_data: (if (vars.icpScore.missing_data is Array) vars.icpScore.missing_data else []) filter ((x) -> x is String),
  // A few facts for the AI's why line.
  facts: {industry: c.industry default null, size: c.size default null, country: c.country default null, annual_revenue: c.annual_revenue default null}
}
