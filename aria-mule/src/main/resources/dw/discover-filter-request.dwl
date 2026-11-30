%dw 2.0
// AC-164: build a single-turn Anthropic request to pre-filter discovery candidates.
// The model receives a compact company list and the ICP description, returns JSON {keep, dropped}.
// Input: vars.discoverCandidates.candidates (array), vars.icp (ICP object)
// Output: Anthropic Messages API request body.
output application/json

var candidates = if (vars.discoverCandidates.candidates is Array) vars.discoverCandidates.candidates else []
var icp        = if (vars.icp is Object) vars.icp else {}
var icpName    = (icp.name default "the seller's target customer") as String
var painPoints = if (icp.pain_points is Array)
  (icp.pain_points map ((p) -> "- " ++ (p default "") as String) joinBy "\n")
  else "Not specified."

// Compact one-line summary per company: domain | name | industry | size
var companyLines = candidates map ((c) ->
  ((c.domain default "unknown") as String)
  ++ " | " ++ ((c.name    default "unknown") as String)
  ++ " | " ++ ((c.industry default "unknown") as String)
  ++ " | " ++ ((c.size    default "unknown") as String)
)
var companyList = companyLines joinBy "\n"
---
{
  model: p('ai.model'),
  max_tokens: 300,
  stream: false,
  messages: [{
    role: "user",
    content:
      "You are a sales filter. The seller sells to: " ++ icpName ++ "\n"
      ++ "Their pain points: \n" ++ painPoints ++ "\n\n"
      ++ "Here are companies returned by a search (domain | name | industry | size):\n"
      ++ companyList ++ "\n\n"
      ++ "Task: based ONLY on the ICP name and pain points above, decide which companies are plausible customers.\n"
      ++ "Keep a company if employees there are likely to experience those exact pain points.\n"
      ++ "Drop a company only if it is clearly the wrong type of organisation for those pain points.\n"
      ++ "Do NOT drop companies because they are large, well-known, or in a broad industry — judge only by fit to the pain points.\n"
      ++ "Reply with ONLY valid JSON, no markdown:\n"
      ++ "{\"keep\":[\"domain1\",\"domain2\",...],\"dropped\":[{\"domain\":\"x\",\"reason\":\"one line\"}]}"
  }]
}
