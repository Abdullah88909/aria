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
  (icp.pain_points map ((pt) -> "- " ++ (pt default "") as String) joinBy "\n")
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
  max_tokens: 600,
  stream: false,
  system: "You are a B2B sales filter. Your job is to identify which companies on a list are plausible buyers for a given seller. Default to KEEPING companies — only drop a company when it is completely impossible for anyone there to be a customer. Output only valid JSON.",
  messages: [{
    role: "user",
    content:
      "Seller's target customer profile: " ++ icpName ++ "\n"
      ++ "Pain points the seller solves:\n" ++ painPoints ++ "\n\n"
      ++ "Companies to filter (domain | name | industry | size):\n"
      ++ companyList ++ "\n\n"
      ++ "Rules:\n"
      ++ "- KEEP a company if any employee there could plausibly experience those pain points.\n"
      ++ "- DROP only if it is impossible — e.g. a government body for a pure B2B SaaS, or a farm for a fintech product.\n"
      ++ "- Do NOT drop because a company is large, well-known, or already has tools — buyers still switch.\n"
      ++ "- When unsure, KEEP.\n"
      ++ "Reply with ONLY valid JSON, no markdown:\n"
      ++ "{\"keep\":[\"domain1\",\"domain2\",...],\"dropped\":[{\"domain\":\"x\",\"reason\":\"one line\"}]}"
  }]
}
