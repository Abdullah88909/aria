%dw 2.0
// Mule's gatekeeper: check every tool call the model asked for before anything runs.
// Input is vars.reply.toolCalls (already cleaned by read-model-reply.dwl).
// Produce a plain Mule object so the flow can read .ok, .error, .message, and .calls.
output application/java
// The tools Mule will run: web_search always; company_research, icp_score, buying_signals and discover_companies only when the Clay key is set.
// AC-123: apollo_research only when apollo key is set; AC-128: location_research only when maps key is set.
var allowedTools = ["web_search"]
  ++ (if (vars.clayEnabled   default false) ["company_research", "icp_score", "buying_signals", "discover_companies"] else [])
  ++ (if (vars.apolloEnabled default false) ["apollo_research"] else [])
  ++ (if (vars.mapsEnabled   default false) ["location_research"] else [])
// discover_companies: optional limit must be a whole number 1-5.
fun limitOk(call) = (call.name != "discover_companies") or (call."input".limit == null) or ((call."input".limit is Number) and (call."input".limit >= 1) and (call."input".limit <= 5) and ((call."input".limit as Number) == floor(call."input".limit as Number)))
// Tools whose input is a company web domain (checked the same way).
// AC-123: apollo_research also takes a domain.
var domainTools = ["company_research", "icp_score", "buying_signals", "apollo_research"]
// icp_score may name a saved ICP profile: lower-case letters, digits, hyphens, 2-40 characters (optional).
fun profileOk(call) = (call.name != "icp_score") or (call."input".profile == null) or ((call."input".profile is String) and (lower(trim(call."input".profile as String)) matches /[a-z0-9][a-z0-9\-]{1,39}/))
// Longest search query Mule accepts.
var maxQueryLength = 300
// Longest domain Mule accepts (the internet's own limit).
var maxDomainLength = 253
// Most tool calls Mule accepts in one model turn.
var maxCallsPerTurn = 10
// The tool calls from the model's reply (a list of {id, name, input}); empty if none.
var calls = (vars.reply.toolCalls default []) filter ((c) -> c is Object)
// Read a text field from a call's input: only real text counts; anything else becomes null.
fun textOf(call, field) = if (call."input"[field] is String) call."input"[field] as String else null
// Tidy a domain: trim, lower-case, drop "http(s)://", "www." and anything after the first "/".
fun tidyDomain(s) = ((lower(trim(s)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// A valid domain: parts of letters/digits/hyphens joined by dots, ending in a 2-63 letter suffix.
fun isDomain(d) = (sizeOf(d) <= maxDomainLength) and (d matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/)
// The cleaned value Mule will use for a call: the trimmed query, or the tidied domain.
fun valueOf(call) = if (domainTools contains (call.name default "")) (if (textOf(call, "domain") != null) tidyDomain(textOf(call, "domain") as String) else null)
  // discover_companies: the saved ICP profile name, trimmed and lower-case.
  else if (call.name == "discover_companies") (if (textOf(call, "profile") != null) lower(trim(textOf(call, "profile") as String)) else null)
  // web_search: the trimmed query.
  else (if (textOf(call, "query") != null) trim(textOf(call, "query") as String) else null)
// True if one call's input is acceptable for its tool.
fun inputOk(call) = if (domainTools contains (call.name default "")) ((valueOf(call) != null) and isDomain(valueOf(call) as String))
  // discover_companies: a profile name (2-40 lower-case letters, digits, hyphens) and an optional limit 1-5.
  else if (call.name == "discover_companies") ((valueOf(call) != null) and ((valueOf(call) as String) matches /[a-z0-9][a-z0-9\-]{1,39}/) and limitOk(call))
  // web_search: non-empty and not too long.
  else ((valueOf(call) != null) and (not isEmpty(valueOf(call))) and (sizeOf(valueOf(call) as String) <= maxQueryLength))
// Any call whose name is not on the allowlist.
var notAllowed = calls filter ((call) -> not (allowedTools contains (call.name default "")))
// Any call without a text id, or with bad input for its tool.
var badInput = calls filter ((call) -> (not (call.id is String)) or isEmpty(call.id default "") or (not inputOk(call)) or (not profileOk(call)) or (call.name == "apollo_research" and call."input".title != null and not (call."input".title is String and sizeOf(trim(call."input".title)) >= 2 and sizeOf(call."input".title) <= 80)))
---
// The model said it wants a tool but sent no tool call.
if (isEmpty(calls)) {ok: false, error: "TOOL_INPUT_INVALID", message: "The model asked to use a tool but sent no tool call."}
// The model asked for a tool that is not allowed (or company_research while Clay is not set up).
else if (not isEmpty(notAllowed)) {ok: false, error: "TOOL_NOT_ALLOWED", message: "The model asked for a tool that is not on the allowlist.", tool: (notAllowed[0].name default null) as String default null}
// Too many calls at once.
else if (sizeOf(calls) > maxCallsPerTurn) {ok: false, error: "TOOL_INPUT_INVALID", message: "The model asked for more than " ++ (maxCallsPerTurn as String) ++ " tool calls at once."}
// A call had a bad id or input.
else if (not isEmpty(badInput)) {ok: false, error: "TOOL_INPUT_INVALID", message: "web_search needs a non-empty query of at most " ++ (maxQueryLength as String) ++ " characters; company_research, icp_score and buying_signals need a web domain like example.com; an icp_score profile must be 2-40 lower-case letters, digits or hyphens; discover_companies needs a profile name and an optional limit 1-5."}
// All good: keep only id, name, and the cleaned value (query or domain, stored as "query").
else {ok: true, calls: calls map ((call) -> {id: call.id as String, name: call.name as String, query: valueOf(call) as String, (profile: lower(trim(call."input".profile as String))) if ((call.name == "icp_score") and (call."input".profile is String)), (title: trim(call."input".title)) if (call.name == "apollo_research" and call."input".title is String), (limit: call."input".limit) if ((call.name == "discover_companies") and (call."input".limit is Number))})}
