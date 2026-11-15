%dw 2.0
// 0.8.0 MCP list_icp_profiles: only the user's own saved ICP profiles (the built-in fallback profile stays hidden, like in the web app).
// Input: the payload from the profiles list flow (icp-profiles-list.dwl).
output application/java
---
{
  // The list could not be read (Object Store problem), if so.
  (error: payload.error) if (payload.error != null),
  // [{name, icp_name, icp_version, saved_at}].
  profiles: payload.profiles default [],
  // How many are saved.
  count: sizeOf(payload.profiles default []),
  // Tell the agent how to use them.
  note: if (isEmpty(payload.profiles default [])) "No saved ICP profiles yet. Create one in the ARIA web app (Setup) first." else "Pass a profile name to account_brief, icp_score or discover_companies."
}
