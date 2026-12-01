%dw 2.0
// The reply's meta block (0.7.1: every value guarded; numbers default to 0, objects to {}).
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// A number, or the fallback.
fun num(v, d) = if (v is Number) v else (try(() -> v as Number).result default d)
// Size of a list, 0 for anything else.
fun count(v) = if (v is Array) sizeOf(v) else 0
// Short names.
var pr = vars.providerResult default {}
// The Clay query facts.
var cq = vars.clayQuery default {}
// The budget check.
var bc = vars.budgetCheck default {}
// The rows.
var rows = if (vars.discoverRows is Array) vars.discoverRows else []
---
{
  (search_plan:vars.sellerPlan) if (vars.sellerPlan is Object),
  // Which provider answered.
  provider: (vars.discoverConfig.provider default "unknown") as String,
  // Clay results used by this call.
  clay_results_used: if (vars.discoverConfig.provider == "clay") num(pr.resultsReturned, 0) else 0,
  // Which ICP was used.
  icp: {profile: vars.icpProfile default null, name: vars.icp.name default null, version: vars.icp.version default null},
  // How the ICP was turned into a Clay search.
  mapping: {
    // Clay industry names used.
    industries: if (cq.used.industries is Array) cq.used.industries else [],
    // Countries used.
    countries: if (cq.used.countries is Array) cq.used.countries else [],
    // Minimum employees used, or null.
    min_employees: if (cq.used.min_employees is Number) cq.used.min_employees else null,
    max_employees: cq.used.max_employees,
    stages: vars.icp.intent.stages default [],
    // ICP keywords with no Clay industry name.
    unmapped_industry_keywords: if (cq.unmapped_industry_keywords is Array) cq.unmapped_industry_keywords else []
  },
  // Counts at each step.
  rejected: vars.discoverRanked.rejected default [],
  research: vars.discoverRanked.research default [],
  counts: {
    // Rows the provider sent.
    reviewed: vars.discoverRanked.evaluated default 0,
    outside: vars.discoverRanked.outside default 0,
    research: sizeOf(vars.discoverRanked.research default []),
    dropped_by_model: sizeOf(vars.discoverFilterResult.dropped default []),
    returned_by_provider: count(pr.rows),
    // Rows with no usable domain.
    dropped_no_domain: num(vars.discoverCandidates.dropped_no_domain, 0),
    // Rows dropped by filters.exclude_domains.
    excluded: num(vars.discoverCandidates.excluded, 0),
    // Rows dropped by filters.tiers.
    filtered_by_tier: num(vars.discoverRanked.filtered_by_tier, 0),
    // Rows in the reply.
    results: sizeOf(rows)
  },
  // How many companies got buying signals.
  signals_ran: sizeOf(rows filter ((r) -> (r is Object) and (r.signals_status == "ran"))),
  // Budget facts.
  budget: {
    // Clay results allowed per 30 days.
    period_budget: num(bc.period_budget, null),
    // Used by discover in this window, including this call.
    used_by_discover: num(bc.used, 0) + (if (vars.discoverConfig.provider == "clay") num(pr.resultsReturned, 0) else 0),
    // Clay's own remaining count, if known.
    clay_remaining: if (pr.quota.remaining is Number) pr.quota.remaining else if (bc.clay_remaining is Number) bc.clay_remaining else null
  }
}
