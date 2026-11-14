%dw 2.0
// What aria-icp-resolve (icp.xml) should load: the saved profile named in the request, never an inline ICP.
output application/java
---
{
  // No inline ICP here.
  icp: null,
  // The profile name (already checked and lower-cased).
  profile: vars.discoverRequest.profileId default null
}
