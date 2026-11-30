%dw 2.0
// Claude decides the full Clay search query from the ICP — no hardcoded taxonomy.
// Input: vars.icp. Output: Anthropic Messages API request body.
output application/json

var icp  = if (vars.icp is Object) vars.icp else {}
var crit = (icp.criteria default []) filter ((c) -> c is Object)

fun criterion(id) = (crit filter ((c) -> c.id == id))[0] default null
fun topGroup(c)   = ((c.groups default []) orderBy ((g) -> -((g.points default 0) as Number)))[0] default null

var icpName = (icp.name default "unknown") as String
var icpDesc = do { var d = (icp.description default "") as String --- if (sizeOf(d) > 200) d[0 to 199] else d }
var pains   = if (icp.pain_points is Array)
  ((icp.pain_points filter ((pt) -> pt is String)) map ((pt) -> "- " ++ (pt as String)) joinBy "\n")
  else "Not specified."

// Employee range that earns points (from ICP criteria).
var empBands = ((criterion("employees").bands default []) filter ((b) -> (b is Object) and (b.min is Number) and ((b.points default 0) as Number) > 0)) orderBy ((b) -> b.min as Number)
var empMin   = if (not isEmpty(empBands)) (empBands[0].min as Number) else null
var empMax   = if (not isEmpty(empBands)) (empBands[-1].max default null) else null
var empText  = if (empMin != null) "Employees that score points: " ++ (empMin as String) ++ (if (empMax != null) "–" ++ (empMax as String) else "+") else null

// Regions from ICP.
var regionVals = (topGroup(criterion("region")).values default []) filter ((v) -> v is String)
var regionText = if (not isEmpty(regionVals)) "Target regions: " ++ (regionVals joinBy ", ") else null
---
{
  model: p('ai.model'),
  max_tokens: 300,
  stream: false,
  system: "You are a Clay company database query builder. Clay uses SQL-like syntax:\n\n  select from companies where <conditions>\n\nAvailable fields:\n- industry = \"LinkedIn industry name\" — only when the ICP clearly targets ONE sector (e.g. hospitals, banks, retail). For stage-based ICPs (startups, Series A-E, growth companies) or horizontal tools (scheduling, HR, finance, sales): OMIT industry entirely — startups exist in every sector.\n- estimated_employee_count >= N\n- estimated_employee_count <= N\n- locations.any(is_headquarters = true and country_name = \"Country Name\")\n- Combine with: and\n\nValid LinkedIn industry names (exact strings): \"Software Development\", \"Technology, Information and Internet\", \"IT Services and IT Consulting\", \"Hospitals and Health Care\", \"Financial Services\", \"Retail\", \"Education Administration Programs\", \"Advertising Services\", \"Human Resources Services\".\n\nIf no meaningful filters: select from companies where estimated_employee_count >= 1\n\nOutput ONLY valid JSON: {\"query\": \"select from companies where ...\", \"reasoning\": \"one sentence\"}",
  messages: [{
    role: "user",
    content:
      "ICP name: " ++ icpName ++ "\n"
      ++ (if (sizeOf(icpDesc) > 0) "Description: " ++ icpDesc ++ "\n" else "")
      ++ "Pain points:\n" ++ pains ++ "\n"
      ++ (if (empText != null) empText ++ "\n" else "")
      ++ (if (regionText != null) regionText ++ "\n" else "")
      ++ "\nWrite the best Clay search query for this ICP. Use industry filter only if the ICP is clearly single-sector."
  }]
}
