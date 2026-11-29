%dw 2.0
// AC-168: parse AI reasoning response into ARIA internal shape.
// Validates all values; falls back to safe defaults on bad output.
// Input: payload = Anthropic API response body
// Output: {score, tier, fit, action, reasoning, what_would_change, confidence, ai_driven}
output application/java
import try from dw::Runtime

var allowedFit    = ["strong", "mid", "weak", "no_fit"]
var allowedAction = ["Contact", "Watch", "Research", "Skip"]
var allowedConf   = ["high", "medium", "low"]

// Extract text from Anthropic response.
var content   = if (payload.content is Array) payload.content else []
var textBlock = (content filter ((b) -> b."type" == "text"))[0]
var raw       = (textBlock.text default "") as String

// Strip markdown fences.
var stripped  = do {
  var t = trim(raw)
  var n = t replace /^```json?\s*/ with ""
  ---
  trim(n replace /\s*```$/ with "")
}

var parsed    = (try(() -> read(stripped, "application/json"))).result default {}
var isValid   = parsed is Object and (parsed.fit is String) and (parsed.action is String)

// Validated fields.
var fit       = if (allowedFit    contains ((parsed.fit    default "") as String)) parsed.fit    else "unknown"
var rawAction = ((parsed.action   default "Research") as String)
// Capitalise first letter for SF picklist.
var action    = if (allowedAction contains rawAction) rawAction
                else if (allowedAction contains ((upper(rawAction[0 to 0]) ++ lower(rawAction[1 to -1])))) (upper(rawAction[0 to 0]) ++ lower(rawAction[1 to -1]))
                else "Research"
var conf      = if (allowedConf   contains ((parsed.confidence default "") as String)) parsed.confidence else "low"

// Score: use model's value if 0-100 integer, else derive from fit.
var rawScore  = parsed.score
var score     = if (rawScore is Number and rawScore >= 0 and rawScore <= 100) rawScore as Number
                else if (fit == "strong") 90
                else if (fit == "mid")    70
                else if (fit == "weak")   40
                else 10

// Tier from score.
var tier      = if (score >= 80) "A" else if (score >= 60) "B" else if (score >= 40) "C" else "D"

var reasoning = (parsed.reasoning        default "No reasoning provided.") as String
var whatWould = (parsed.what_would_change default "No change analysis.") as String
---
if (not isValid)
  // Fallback: signal caller to use DataWeave rules.
  {score: null, tier: null, fit: null, action: null, reasoning: null, what_would_change: null, confidence: null, ai_driven: false}
else
  {
    score:            score,
    tier:             tier,
    fit:              fit,
    action:           action,
    reasoning:        reasoning,
    what_would_change: whatWould,
    confidence:       conf,
    ai_driven:        true
  }
