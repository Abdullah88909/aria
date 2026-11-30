%dw 2.0
// AC-096 (AI analysis path): parse the model's structured JSON response into the same shape as pipeline-analysis.dwl.
// Falls back to safe defaults if the model's JSON is malformed or missing expected keys.
// Input: payload = Anthropic Messages API response {content: [{type: "text", text: "..."}], ...}
// Output: {readings, action, reason, what_would_change, provider, model_used}
output application/java
import try from dw::Runtime

// Extract the first text block from the model response.
var content = if (payload.content is Array) payload.content else []
var textBlock = (content filter ((b) -> b is Object and b."type" == "text"))[0]
var raw = (textBlock.text default "") as String

// Strip markdown code fences if the model wrapped the JSON.
var stripped = do {
  var trimmed = trim(raw)
  var noFence = trimmed replace /^```json?\s*/  with ""
  ---
  trim(noFence replace /\s*```$/ with "")
}

// Parse the JSON; on failure, return an empty object.
var parsed = (try(() -> read(stripped, "application/json"))).result default {}

// Validate and default each field.
var allowedFit      = ["strong", "mid", "weak", "unknown"]
var allowedTiming   = ["hot", "warm", "none", "unknown"]
var allowedCoverage = ["sufficient", "thin"]
var allowedRel      = ["none", "customer", "open_opportunity", "owned_and_active", "opted_out"]
var allowedActions  = ["contact", "research", "watch", "skip", "hand_to_owner"]

var readingsRaw = if (parsed.readings is Object) parsed.readings else {}

var fit          = if (allowedFit      contains ((readingsRaw.fit          default "") as String)) readingsRaw.fit          else "unknown"
var timing       = if (allowedTiming   contains ((readingsRaw.timing       default "") as String)) readingsRaw.timing       else "unknown"
var coverage     = if (allowedCoverage contains ((readingsRaw.coverage     default "") as String)) readingsRaw.coverage     else "thin"
var relationship  = if (allowedRel     contains ((readingsRaw.relationship default "") as String)) readingsRaw.relationship  else "none"
var eaRaw        = if (parsed.evidence_against is Array) parsed.evidence_against else []
var action       = if (allowedActions  contains ((parsed.action            default "") as String)) parsed.action            else "skip"
var reason       = if (parsed.reason            is String) parsed.reason            else "AI analysis returned no reason."
var whatWould    = if (parsed.what_would_change  is String) parsed.what_would_change  else "No change analysis returned."

---
{
  readings: {
    fit:              fit,
    timing:           timing,
    coverage:         coverage,
    relationship:     relationship,
    evidence_against: eaRaw
  },
  action:            action,
  reason:            reason,
  what_would_change: whatWould,
  provider:          "anthropic",
  model_used:        (payload.model default null)
}
