%dw 2.0
// Build vars.clayQuery from vars.aiQueryResult (the AI-generated Clay query).
// Falls back to size-only if aiQueryResult is null or fails the safety check.
output application/java

var r   = vars.aiQueryResult default {}
var raw = if (r.query is String) trim(r.query as String) else null
// Safety: query must start with the expected prefix — no arbitrary input reaches Clay.
var q   = if (raw != null and (lower(raw) startsWith "select from companies where")) raw else null
---
if (q != null)
  {query: q, used: {ai_generated: true, reasoning: (r.reasoning default "") as String}}
else
  {query: "select from companies where estimated_employee_count >= 1", used: {ai_generated: false, reasoning: (r.reasoning default "AI fallback") as String}}
