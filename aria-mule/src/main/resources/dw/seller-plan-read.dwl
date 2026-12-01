%dw 2.0
output application/java
import try from dw::Runtime
var cfg = vars.discoverConfig
var text = ((payload.content default []) filter ((b) -> b."type" == "text"))[0].text
var plan = try(() -> read(trim(text), "application/json")).result default {}
var intent = vars.icp.intent default {}
var complex = not isEmpty((intent.other default []) ++ (intent.stages default []))
var allowed = (if (cfg.clayKeySet default false) ["clay"] else []) ++ (if (cfg.searchKeySet default false) ["exa"] else [])
// Do not spend the Clay allowance on an untargeted company search when public evidence is essential.
var mapped = vars.clayQuery.used default {}
var hasClayFilter = !isEmpty((mapped.industries default []) ++ (mapped.countries default [])) or mapped.min_employees != null or mapped.max_employees != null
var useful = plan.provider != "clay" or hasClayFilter or !complex or !(allowed contains "exa")
var valid = useful and (plan is Object) and (allowed contains plan.provider) and (plan.focus is String) and (not isEmpty(trim(plan.focus))) and (plan.reason is String)
fun short(v) = if (v is String) trim(v)[0 to 299] else null
---
{
  provider:if (cfg.provider=="mock") "mock" else if (valid) plan.provider else if (complex and (allowed contains "exa")) "exa" else cfg.provider,
  origin:if (valid) "model" else "fallback",
  reason:if (valid) short(plan.reason) else "Using the saved buyer requirements and available sources.",
  focus:if (valid) short(plan.focus) else null,
  verification:if (valid) short(plan.verification) else null
}
