%dw 2.0
// Build an Anthropic request that asks Claude which LinkedIn/Clay industry names
// best match this ICP. Claude uses its own knowledge — no hardcoded map.
// Input: vars.icp. Output: Anthropic Messages API request body.
output application/json
var icp = if (vars.icp is Object) vars.icp else {}
var icpName = (icp.name default "unknown") as String
var painPoints = if (icp.pain_points is Array)
  (icp.pain_points map ((pt) -> "- " ++ ((pt default "") as String)) joinBy "\n")
  else "Not specified."
---
{
  model: p('ai.model'),
  max_tokens: 200,
  stream: false,
  system: "You are a Clay company database query builder. Clay uses LinkedIn's exact industry taxonomy. You MUST use only these exact strings — never abbreviate or paraphrase them.\n\nTech/startup examples:\n- \"Software Development\"\n- \"Technology, Information and Internet\"\n- \"IT Services and IT Consulting\"\n- \"Computer and Network Security\"\n- \"Internet Publishing\"\n- \"Internet Marketplace Platforms\"\n- \"Artificial Intelligence\"\n- \"Financial Services\"\n- \"Hospitals and Health Care\"\n- \"Retail\"\n- \"Staffing and Recruiting\"\n- \"Human Resources Services\"\n- \"Advertising Services\"\n- \"Business Consulting and Services\"\n\nNEVER use: \"Internet\", \"Technology\", \"Software\", \"SaaS\", \"Startups\" — these are NOT valid Clay industry values. Output only valid JSON.",
  messages: [{
    role: "user",
    content:
      "Customer profile name: " ++ icpName ++ "\n"
      ++ "Pain points:\n" ++ painPoints ++ "\n\n"
      ++ "List 1 to 5 Clay/LinkedIn industry names (from the exact list in your instructions) that describe companies this seller targets.\n"
      ++ "Reply with ONLY a JSON object: {\"industries\": [\"Industry Name\", ...]}"
  }]
}
