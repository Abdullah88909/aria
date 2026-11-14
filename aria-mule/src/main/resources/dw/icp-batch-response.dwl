%dw 2.0
// Build the reply for POST /api/v1/icp/score: all results, the ranking, and the ICP version.
output application/json
// The rows in the order the domains were sent.
var results = vars.icpResults default []
// Rows that have a score, with their position (to keep the sent order when scores tie).
var scored = (results map ((r, i) -> {d: r.domain, s: r.score, i: i})) filter ((x) -> x.s is Number)
---
{
  // One row per domain: {domain, company, score, tier, breakdown, missing_data, error?}.
  results: results,
  // Scored domains, best first (ties keep the order they were sent in); errors are left out.
  ranked: (scored orderBy ((x) -> (-(x.s) * 1000) + x.i)) map ((x) -> x.d),
  // Which ICP version scored these.
  icp_version: vars.icp.version default null,
  // The ICP's name.
  icp_name: vars.icp.name default null,
  // Which ICP: "default", "inline" or a saved profile name.
  icp_profile: vars.icpProfile default "default",
  // Reminder that Clay data can be stale.
  data_note: vars.icp.data_note default null,
  // Trace ID for support.
  correlation_id: correlationId
}
