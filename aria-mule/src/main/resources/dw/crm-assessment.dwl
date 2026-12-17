%dw 2.0
// Only Mule's saved evidence can replace the fresh company lookup. Browser values are checks.
output application/java
import try from dw::Runtime
var req = vars.crmRequest
var fresh = vars.briefFit
var saved = try(() -> read(vars.crmDiscovery as String,"application/json")).result default {}
var profile = saved.meta.icp default {}
var row = ((saved.results default []) filter ((r) -> r.domain == req.domain))[0] default {}
var valid = profile.profile == req.profile and profile.version == fresh.icp_version and (row.score is Number) and (row.tier is String)
---
if (req.assessmentKey == null) fresh
else if (not valid) {stale:true}
else (fresh - "score" - "tier" - "breakdown" - "missing_data" - "data_coverage" - "data_source") ++ {
  score:row.score, tier:row.tier, breakdown:row.breakdown, missing_data:row.missing_data,
  data_coverage:row.data_coverage, data_source:"Discovery"
}
