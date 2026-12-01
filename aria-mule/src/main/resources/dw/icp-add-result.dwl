%dw 2.0
// Add one domain's result to the batch list (vars.icpResults), from vars.account and vars.icpScore.
output application/java
// The account context for this domain (see account-context.dwl).
var a = vars.account
// The score object, or null if we could not score.
var s = vars.icpScore
// This domain's row: an error row, a not-found row, or a scored row.
var row = if (not (a.ok default false)) {domain: a.domain, company: null, score: null, tier: null, breakdown: [], missing_data: [], error: a.error}
  // Clay worked but has no company for this domain.
  else if ((not (a.profile.found default false)) and (a.profile.match_warning != null)) {domain: a.domain, company: null, score: null, tier: null, breakdown: [], missing_data: [], match_warning: a.profile.match_warning, error: {code: "CLAY_DOMAIN_MISMATCH", reason: "clay_returned_a_different_company", status: null}}
  // Clay worked but has no company for this domain.
  else if (not (a.profile.found default false)) {domain: a.domain, company: null, score: null, tier: null, breakdown: [], missing_data: [], error: {code: "CLAY_NOT_FOUND", reason: "no_company_for_domain", status: null}}
  // Scored.
  else {domain: a.domain, company: a.profile.name default null, score: s.score, tier: s.tier, breakdown: s.breakdown, (qualification: vars.qualification) if (not isEmpty(vars.icp.intent.stages default [])), missing_data: s.missing_data, cached: a.cached default false, (match_warning: a.profile.match_warning) if (a.profile.match_warning != null)}
---
// The old list plus this row, with the ICP name, version and profile on every row.
(vars.icpResults default []) ++ [row ++ {icp_name: vars.icp.name default null, icp_version: vars.icp.version default null, icp_profile: vars.icpProfile default null}]
