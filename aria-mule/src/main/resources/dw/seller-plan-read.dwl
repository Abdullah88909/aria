%dw 2.0
import first from dw::core::Strings
output application/java
import try from dw::Runtime
var cfg = vars.discoverConfig
// Prefer the named plan. Accept older JSON text replies, including fenced JSON.
var blocks = if (payload.content is Array) payload.content else []
var proposal = (blocks filter ((b) -> b."type" == "tool_use" and b.name == "propose_search_plan"))[0]
var text = trim(((blocks filter ((b) -> b."type" == "text" and b.text is String)) map $.text) joinBy "")
var jsonText = (text replace /(?i)^`{3}(json)?\s*/ with "") replace /\s*`{3}$/ with ""
var parsed = if (proposal != null) proposal."input" else try(() -> read(jsonText, "application/json")).result
var plan = if (parsed is Object) parsed else {}
var intent = vars.icp.intent default {}
var complex = not isEmpty((intent.other default []) ++ (intent.stages default []))
var allowed = (if (cfg.clayKeySet default false) ["clay"] else []) ++ (if (cfg.searchKeySet default false) ["exa"] else [])
// Do not spend the Clay allowance on an untargeted company search when public evidence is essential.
var mapped = vars.clayQuery.used default {}
var hasClayFilter = !isEmpty((mapped.industries default []) ++ (mapped.countries default [])) or mapped.min_employees != null or mapped.max_employees != null
var useful = plan.provider != "clay" or hasClayFilter or !complex or !(allowed contains "exa")
fun hasText(v) = v is String and !isEmpty(trim(v))
fun short(v) = if (hasText(v)) first(trim(v), 300) else null
// Keep provider details out of seller messages, while distinguishing each fallback path.
var errorKind = vars.plannerError default null
var fallbackReason =
  if (cfg.provider == "mock") "This search used sample data."
  else if (cfg.aiKeySet == false) "AI search planning is not configured."
  else if (vars.icp.intent == null) "This saved profile has no structured buyer requirements for the AI planner."
  else if (errorKind == "TIMEOUT") "The AI planner timed out."
  else if (errorKind == "TOO_MANY_REQUESTS") "The AI service reached its request limit."
  else if (["UNAUTHORIZED","FORBIDDEN"] contains errorKind) "The AI service denied access to the planner."
  else if (errorKind != null) "The AI planning request failed."
  else if (!(parsed is Object)) "The AI service returned no readable search plan."
  else if (!hasText(plan.provider) or !hasText(plan.focus) or !hasText(plan.reason)) "The AI plan was missing a source, search focus, or explanation."
  else if (!(allowed contains plan.provider)) "The AI plan selected an unavailable search source."
  else if (!useful) "The proposed Clay search was too broad to verify the buyer requirements."
  else null
var valid = fallbackReason == null
---
{
  provider:if (cfg.provider=="mock") "mock" else if (valid) plan.provider else if (complex and (allowed contains "exa")) "exa" else cfg.provider,
  origin:if (valid) "model" else "fallback",
  reason:if (valid) short(plan.reason) else fallbackReason,
  focus:if (valid) short(plan.focus) else null,
  verification:if (valid) short(plan.verification) else null
}
