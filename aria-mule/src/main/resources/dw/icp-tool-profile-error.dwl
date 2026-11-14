%dw 2.0
// What the icp_score tool tells the AI when the requested ICP profile cannot be used (bad name or not saved).
output application/java
---
{
  // The domain asked about.
  domain: vars.toolCall.query,
  // Not scored.
  found: false,
  // No score.
  score: null,
  // No tier.
  tier: null,
  // The error code, for example ICP_PROFILE_NOT_FOUND.
  error: vars.icpResolve.error,
  // Plain-English reason for the AI to pass on.
  message: vars.icpResolve.message,
  // The profile name that was asked for.
  icp_profile: vars.toolCall.profile default null,
  // No sources.
  sources: []
}
