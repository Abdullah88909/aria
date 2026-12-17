%dw 2.0
// The discover reply (contract shape): {results: [{domain, company, score, tier, top_signals, why_fits}], meta}.
// Each result carries the same score, evidence and criterion breakdown into the account page.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The AI lines by domain ({} when there are none).
var why = if (vars.whyRead.lines is Object) vars.whyRead.lines else {}
// The rows ([] when none).
var rows = if (vars.discoverRows is Array) vars.discoverRows else []
// One why line for a domain, or null.
fun whyFor(d) = do { var w = try(() -> why[d as String]).result default null --- if (w is String) w else null }
---
{
  // The ranked companies.
  results: (rows filter ((r) -> (r is Object) and (r.domain is String))) map ((r) -> {
    // Domain.
    (action:r.action) if (r.action != null),
    (action_reason:r.action_reason) if (r.action != null),
    qualification: r.qualification,
    breakdown: r.breakdown,
    data_coverage: r.data_coverage,
    missing_data: r.missing_data,
    (assessmentKey: vars.discoverCacheKey) if (vars.discoverCacheKey is String),
    domain: r.domain as String,
    // Company name or null.
    company: if (r.company is String) r.company else null,
    // ICP score or null.
    score: if (r.score is Number) r.score else null,
    // Tier or null.
    tier: if (r.tier is String) r.tier else null,
    // Signal names (always a list).
    top_signals: (if (r.top_signals is Array) r.top_signals else []) filter ((x) -> x is String),
    // The AI's line, or null.
    (observations: r.observations) if (r.observations is Array),
    (priority_matches: r.priority_matches default 0) if (r.observations is Array),
    (signal_strength: r.signal_strength) if (r.observations is Array),
    (signals_status: r.signals_status) if (r.observations is Array),
    why_fits: whyFor(r.domain)
  }),
  // Extra facts next to results (allowed by the contract).
  meta: (if (vars.discoverMeta is Object) vars.discoverMeta else {}) ++ {
    // Not from the cache.
    cached: false,
    // ok, ai_failed, ai_not_configured, ai_no_usable_lines or skipped.
    why_fits_status: (vars.whyRead.status default vars.whyStatusCode default "skipped") as String,
    // Request id.
    correlation_id: correlationId
  }
}
