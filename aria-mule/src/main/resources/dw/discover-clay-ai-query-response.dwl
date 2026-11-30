%dw 2.0
// Parse Claude's Clay query decision from Anthropic Messages API response.
// Returns {query, reasoning} — query is null if parsing fails or query is unsafe.
output application/java
import try from dw::Runtime

var content   = if (payload.content is Array) payload.content else []
var textBlock = (content filter ((b) -> b is Object and b."type" == "text"))[0]
var raw       = trim((textBlock.text default "") as String)
var stripped  = trim((raw replace /^```json?\s*/ with "") replace /\s*```$/ with "")
var parsed    = (try(() -> read(stripped, "application/json"))).result default {}

var q         = if (parsed.query is String) trim(parsed.query as String) else null
var reasoning = if (parsed.reasoning is String) (parsed.reasoning as String) else ""

// Safety: must start with the expected prefix — no arbitrary input reaches Clay.
var safeQ     = if (q != null and (lower(q) startsWith "select from companies where")) q else null
---
{query: safeQ, reasoning: reasoning}
