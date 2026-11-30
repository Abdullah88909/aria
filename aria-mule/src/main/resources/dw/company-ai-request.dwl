%dw 2.0
// AC-167: build an Anthropic reasoning request for one company.
// AI reads full context and decides fit + action — replaces keyword scoring and decision rules.
// Input: payload = Clay company profile; vars.icp, vars.signalResult, vars.apolloResult?, vars.historicalContext?
// Output: Anthropic Messages API request body.
output application/json

var company    = if (payload is Object) payload else {}
var icp        = if (vars.icp is Object) vars.icp else {}
var sigs       = if (vars.signalResult is Object) vars.signalResult else {}
var apollo     = if (vars.apolloResult is Object) vars.apolloResult else {}
var history    = if (vars.historicalContext is String and sizeOf(vars.historicalContext) > 0) vars.historicalContext else null

// ICP description.
var icpName    = (icp.name default "the seller's target customer") as String
var icpPains   = if (icp.pain_points is Array)
  (icp.pain_points map ((pt) -> "- " ++ (pt default "") as String) joinBy "\n")
  else "Not specified."

// Company facts.
var cName      = (company.name     default company.domain default "unknown") as String
var cIndustry  = (company.industry default "unknown") as String
var cSize      = (company.size     default "unknown") as String
var cType      = (company."type"   default "unknown") as String
var cCountry   = (company.country  default "unknown") as String
var cDesc      = do { var d = (company.description default "") as String --- if (sizeOf(d) > 300) d[0 to 299] else d }

// Top signals (up to 5, detected only).
var sigList    = if (sigs.signals is Array) sigs.signals else []
var detected   = (sigList filter ((s) -> s.status == "detected")) map ((s) ->
  "- " ++ (s.signal default "unknown") as String ++ ": " ++ (s.evidence default "") as String)
var sigsText   = if (isEmpty(detected)) "No buying signals detected." else (detected joinBy "\n")

// Apollo tech stack (up to 8 items).
var techItems  = if (apollo.tech_stack is Array) ((apollo.tech_stack filter ((t, i) -> i < 8)) map ((t) -> (t default "") as String)) else []
var techStack  = if (not isEmpty(techItems)) ("Tech stack: " ++ (techItems joinBy ", ")) as String else null

---
{
  model: p('ai.model'),
  max_tokens: 400,
  stream: false,
  messages: [{
    role: "user",
    content:
      "You are a B2B sales AI. Decide if this company is a fit for the seller.\n\n"
      ++ "SELLER ICP: " ++ icpName ++ "\n"
      ++ "Pain points:\n" ++ icpPains ++ "\n\n"
      ++ "COMPANY:\n"
      ++ "Name: " ++ cName ++ "\n"
      ++ "Industry: " ++ cIndustry ++ "\n"
      ++ "Size: " ++ cSize ++ "\n"
      ++ "Type: " ++ cType ++ "\n"
      ++ "Country: " ++ cCountry ++ "\n"
      ++ (if (sizeOf(cDesc) > 0) "Description: " ++ cDesc ++ "\n" else "")
      ++ (if (techStack != null) techStack ++ "\n" else "")
      ++ "\nBUYING SIGNALS:\n" ++ sigsText ++ "\n"
      ++ (if (history != null) "\nHISTORICAL CONTEXT:\n" ++ history ++ "\n" else "")
      ++ "\nReturn ONLY valid JSON — no markdown, no explanation:\n"
      ++ "{\"fit\":\"strong|mid|weak|no_fit\",\"score\":0-100,\"reasoning\":\"one sentence\","
      ++ "\"action\":\"Contact|Watch|Research|Skip\",\"what_would_change\":\"one sentence\","
      ++ "\"confidence\":\"high|medium|low\"}"
  }]
}
