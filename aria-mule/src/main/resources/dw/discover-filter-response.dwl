%dw 2.0
// AC-165: parse the AI filter response into {filtered, dropped, fallback}.
// Opt-out model: a domain is kept unless explicitly named in dropped.
// On any parse failure, fallback=true and all candidates pass through.
// Input: payload = Anthropic API response; vars.discoverCandidates.candidates = original list
// Output: {filtered: [domain strings kept], dropped: [{domain, reason}], fallback: boolean}
output application/java
import try from dw::Runtime

var candidates = if (vars.discoverCandidates.candidates is Array) vars.discoverCandidates.candidates else []
var allDomains  = candidates map ((c) -> (c.domain default "") as String)

// Extract first text block from the model response.
var content  = if (payload.content is Array) payload.content else []
var textBlock = (content filter ((b) -> b."type" == "text"))[0]
var raw      = (textBlock.text default "") as String

// Strip markdown fences.
var stripped = do {
  var trimmed = trim(raw)
  var noFence = trimmed replace /^```json?\s*/ with ""
  ---
  trim(noFence replace /\s*```$/ with "")
}

// Parse; fall back to empty object on failure.
var parsed   = (try(() -> read(stripped, "application/json"))).result default {}
var keepList = if (parsed.keep is Array) (parsed.keep map ((d) -> lower(trim((d default "") as String)))) else null
var dropList = if (parsed.dropped is Array) parsed.dropped else []

// Opt-out: keep everything NOT explicitly in dropped; ignore keepList (defensive).
var droppedDomains = dropList map ((d) -> lower(trim((d.domain default "") as String)))
var isFallback     = (keepList == null) and isEmpty(dropList) and not isEmpty(raw)

---
if (isFallback or (not (parsed is Object)))
  // Malformed response — pass everything through.
  {filtered: allDomains, dropped: [], fallback: true}
else
  {
    // Keep any domain not explicitly dropped.
    filtered: allDomains filter ((d) -> not (droppedDomains contains lower(trim(d)))),
    dropped:  dropList map ((d) -> {domain: (d.domain default "unknown") as String, reason: (d.reason default "") as String}),
    fallback: false
  }
