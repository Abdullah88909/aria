%dw 2.0
// One company's row after scoring (inside the parallel loop): what the reply and the ranking need (0.7.1: nulls guarded).
// Fit and tier always come from the same criterion breakdown.
output application/java
// The company.
var c = vars.candidate default {}
// Signal results, or null.
var sr = vars.signalResult
// The signals summary, or {}.
var sum = if ((sr is Object) and (sr.summary is Object)) sr.summary else {}
---
{
  // Exa can use Apollo for company facts even when funding is irrelevant.
  enrichment_unavailable: vars.stageRecord.unavailable default false,
  // Only an unresolved mandatory round can cause a funding outage for the whole search.
  verification_failed: (vars.stageRecord.unavailable default false) and
    !isEmpty(vars.icp.intent.stages default []) and vars.qualification.status == "research",
  qualification: vars.qualification,
  // Save exactly what was observed during this search.
  (observations: sr.signals) if (sr.signals is Array),
  breakdown: vars.icpScore.breakdown default [],
  data_coverage: vars.icpScore.data_coverage,
  domain: c.domain default null,
  // Company name.
  company: c.name default null,
  // Rules-based fit score.
  score: if (vars.icpScore.score is Number) vars.icpScore.score else null,
  // Tier associated with that score.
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
  facts: {industry: c.industry default null, size: c.size default null, country: c.country default null, annual_revenue: c.annual_revenue default null, funding_stage: vars.qualification.stage}

}
