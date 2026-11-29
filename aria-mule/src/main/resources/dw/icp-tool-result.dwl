%dw 2.0
// What the icp_score tool gives the AI: the score object plus key profile fields, so it can explain the breakdown.
output application/java
// The account context (see account-context.dwl).
var a = vars.account
// The profile, or an empty object.
var p = a.profile default {}
// The score object, or null.
var s = vars.icpScore
---
// Clay has no company for this domain: say so plainly, with no score.
if (not (p.found default false)) {domain: a.domain, found: false, score: null, tier: null, message: if (p.match_warning != null) "Clay returned a different company for this domain, so it was not scored." else "Clay has no company for this domain, so it cannot be scored.", (match_warning: p.match_warning) if (p.match_warning != null), icp_name: vars.icp.name default null, icp_version: vars.icp.version default null, icp_profile: vars.icpProfile default null, sources: []}
// Scored: score, tier, why, what is missing, plus the key facts used.
else {
  // The domain scored.
  domain: a.domain,
  // Yes, Clay found it.
  found: true,
  // Clay's record name does not fit the domain (maybe a sub-brand), if so.
  (match_warning: p.match_warning) if (p.match_warning != null),
  // Whole-number score 0-100.
  score: s.score,
  // Tier A (>=80), B (60-79), C (40-59), D (<40).
  tier: s.tier,
  // One row per criterion: value, points, max, reason.
  breakdown: s.breakdown,
  // Criteria with no data (scored 0, never guessed).
  missing_data: s.missing_data,
  // AC-149: data_coverage 0-100; needed by crm.xml to detect absent scoring data.
  data_coverage: s.data_coverage,
  // ICP version and name.
  icp_version: s.icp_version,
  // ICP name.
  icp_name: s.icp_name,
  // Which ICP: "default", "inline" or a saved profile name.
  icp_profile: vars.icpProfile default null,
  // Key profile facts the score used.
  company: {name: p.name, size: p.size, "type": p."type", industry: p.industry, location: p.location, country: p.country, annual_revenue: p.annual_revenue, total_funding_usd: p.total_funding_usd, linkedin_url: p.linkedin_url},
  // Where the data came from.
  data_source: p.data_source default "Clay company database",
  // Reminder that Clay data can be stale.
  data_note: vars.icp.data_note default null,
  // Web addresses to cite (company site and LinkedIn).
  sources: p.sources default []
}
