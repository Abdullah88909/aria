%dw 2.0
// Compute the four readings (Fit, Timing, Coverage, Relationship) from ICP score, signals, relationship stub, and evidence-against list.
// Input: payload = {icpScore, signalsSummary, signalsStatus, relationship: {type, owner?}, evidenceAgainst}
// Output: {fit, timing, coverage, relationship, evidence_against}
output application/java

// ICP score object from icp-score.dwl.
var icpScore = if (payload.icpScore is Object) payload.icpScore else {}
// Signals summary from signals-detect.dwl / signals-ai-merge.dwl.
var summary = if (payload.signalsSummary is Object) payload.signalsSummary else {}
// Status of the signals run: "ran" | "not_configured" | "error" | "skipped_limit" | "mock_provider".
var signalsStatus = (payload.signalsStatus default "unknown") as String
// Relationship stub: {type, owner?}. Live Salesforce read is Phase 3.
var rel = if (payload.relationship is Object) payload.relationship else {"type": "none"}
// Evidence-against list supplied by the caller (entity and event checks in a later Phase 2 behaviour).
var evidenceAgainst = if (payload.evidenceAgainst is Array) payload.evidenceAgainst else []

// Fit: data_coverage < 40 -> unknown regardless of tier; A -> strong; B -> mid; C/D -> weak.
var dataCoverage = if (icpScore.data_coverage is Number) icpScore.data_coverage else 0
var tier = if (icpScore.tier is String) icpScore.tier else "D"
var fit =
  if (dataCoverage < 40) "unknown"
  else if (tier == "A") "strong"
  else if (tier == "B") "mid"
  else "weak"

// Timing: signals must have status "ran"; then map total_strength to hot/warm/none.
var totalStrength = if (summary.total_strength is Number) summary.total_strength else 0
var timing =
  if (signalsStatus != "ran") "unknown"
  else if (totalStrength >= 6) "hot"
  else if (totalStrength >= 3) "warm"
  else "none"

// Coverage: data_coverage >= 60 -> sufficient (matches "missing weight < 40%" in rule 3).
var coverage = if (dataCoverage >= 60) "sufficient" else "thin"

// Relationship: pass through the type string.
var relationship = if (rel."type" is String) rel."type" else "none"

---
{
  fit: fit,
  timing: timing,
  coverage: coverage,
  relationship: relationship,
  evidence_against: evidenceAgainst
}
