%dw 2.0
// Build the reply for GET /api/v1/icp/profiles from all saved profiles (payload: name -> saved JSON text) and the default ICP.
output application/json
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Turn one saved value into an object, or null.
fun parse(v) = do { var t = if (v is String) v else (try(() -> v as String).result default "") --- try(() -> read(t, "application/json")).result default null }
// Saved entries as {name, icp_name, icp_version, saved_at}, sorted by name.
var saved = ((if (payload is Object) (payload pluck ((v, k) -> {name: k as String, p: parse(v)})) else []) filter ((e) -> e.p is Object)) map ((e) -> {name: e.name, icp_name: e.p.icp.name default null, icp_version: e.p.icp.version default null, saved_at: e.p.saved_at default null}) orderBy ((e) -> e.name)
---
{
  // The built-in default (from icp.json); it cannot be changed or deleted.
  "default": {name: "default", icp_name: vars.icpDefault.name default null, icp_version: vars.icpDefault.version default null, read_only: true},
  // Saved custom profiles.
  profiles: saved,
  // How many are saved.
  count: sizeOf(saved),
  // The most that can be saved.
  max: vars.maxProfiles default 20,
  // Trace ID for support.
  correlation_id: correlationId
}
