%dw 2.0
// 0.8.0 MCP: turn one MCP tools/call (vars.mcpTool + the arguments in payload) into the same shape the AI agent loop uses,
// so validate-tool-calls.dwl (the one gatekeeper) checks calls from outside agents exactly like calls from ARIA's own agent.
output application/java
// account_brief and draft_outreach take the same input as icp_score (a domain + optional profile), so they are checked as icp_score.
var checkedAs = if ((vars.mcpTool == "account_brief") or (vars.mcpTool == "draft_outreach")) "icp_score" else vars.mcpTool
// The MCP arguments; anything that is not an object becomes an empty object (the validator then rejects it).
var args = if (payload is Object) payload else {}
---
{
  // One call, like one tool_use block from the model.
  toolCalls: [
    {
      // A fixed id: MCP runs exactly one tool per request.
      id: "mcp",
      // The tool name the validator checks against its allowlist.
      name: checkedAs,
      // discover_companies calls its saved profile "profile"; MCP callers may also send "profileId" (same as the REST API).
      "input": if ((checkedAs == "discover_companies") and (args.profile == null) and (args.profileId != null)) (args ++ {profile: args.profileId}) else args
    }
  ]
}
