%dw 2.0
// After one tool call, record its result for the model and for ARIA's final answer.
// Works for both tools: web_search gives a list of results, company_research gives one profile object.
// Produce a plain Mule object; the flow copies each field into its own variable.
output application/java
// web_search results: the list itself, or an empty list.
var results = if (payload is Array) payload else []
// company_research profile: the object itself, or null.
var profile = if (payload is Object) payload else null
// The web addresses this call found: result URLs for web_search, the profile's sources for company_research.
var newSources = if (profile != null) ((profile.sources default []) filter ((u) -> u is String)) else (results map ((r) -> r.url default ""))
// What the model gets to read: the profile without the sources list, or the results list.
var forModel = if (profile != null) (profile - "sources") else results
---
{
  // Add a tool_result block that answers the model's call (matched by tool_use_id).
  toolResults: (vars.toolResults default []) ++ [{
    // Block type the Messages format uses for tool answers.
    "type": "tool_result",
    // Same id the model gave its tool_use block.
    tool_use_id: vars.toolCall.id,
    // The trimmed result, written as one line of JSON text (the format accepts a string here).
    content: write(forModel, "application/json", {indent: false})
  }],
  // Remember which tool ran and with what input (the query, or the domain for company_research).
  toolsUsed: (vars.toolsUsed default []) ++ [{name: vars.toolCall.name, query: vars.toolCall.query}],
  // Add the new web addresses to the list, skipping blanks and repeats.
  sources: ((vars.sources default []) ++ (newSources filter ((u) -> not isEmpty(u)))) distinctBy ((u) -> u)
}
