%dw 2.0
// Parse Claude's industry list from an Anthropic Messages API response.
// Input: payload = Anthropic response. Output: Array<String> of LinkedIn industry names, or [].
output application/java
import try from dw::Runtime
var content = if (payload.content is Array) payload.content else []
var textBlock = (content filter ((b) -> b is Object and b."type" == "text"))[0]
var raw = trim((textBlock.text default "") as String)
var stripped = trim((raw replace /^```json?\s*/ with "") replace /\s*```$/ with "")
var parsed = (try(() -> read(stripped, "application/json"))).result default {}
---
if (parsed.industries is Array)
  (parsed.industries filter ((i) -> (i is String) and not isEmpty(trim(i as String)))) map ((i) -> trim(i as String))
else []
