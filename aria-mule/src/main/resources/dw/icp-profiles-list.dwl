%dw 2.0
// Build the reply for GET /api/v1/icp/profiles from vars.savedList (one row per saved profile, built in icp.xml) and the default ICP.
output application/json
// The saved rows, sorted by name.
var saved = ((vars.savedList default []) as Array) orderBy ((e) -> e.name)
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
