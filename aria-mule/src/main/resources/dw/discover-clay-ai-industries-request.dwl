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
  max_tokens: 150,
  stream: false,
  system: "You are a sales database query builder. Map customer profiles to LinkedIn industry names exactly as LinkedIn uses them (e.g. 'Software Development', 'Hospitals and Health Care', 'Financial Services', 'Retail', 'IT Services and IT Consulting'). Output only valid JSON.",
  messages: [{
    role: "user",
    content:
      "Customer profile name: " ++ icpName ++ "\n"
      ++ "Pain points:\n" ++ painPoints ++ "\n\n"
      ++ "List 1 to 5 LinkedIn industry names that describe the companies this seller targets.\n"
      ++ "Reply with ONLY a JSON object: {\"industries\": [\"Industry Name\", ...]}"
  }]
}
