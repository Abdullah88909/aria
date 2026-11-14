%dw 2.0
// The discover request built from the agent's discover_companies tool call (vars.toolCall: query = profile name, optional limit).
output application/java
---
{
  // The saved ICP profile name.
  profileId: vars.toolCall.query default null,
  // How many companies (the tool allows 1-5; default 5).
  limit: vars.toolCall.limit default 5
}
