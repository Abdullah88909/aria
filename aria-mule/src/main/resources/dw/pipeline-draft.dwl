%dw 2.0
// AC-100: draft claim-map step — annotates each draft claim with its verification verdict.
// Unsupported timing or signal claims are rewritten as questions rather than assertions.
// Input: payload = {analysis: {readings, action, reason, what_would_change}, claim_verdicts: [...], seller_config: {...}}
// Output: {draft_context: {...}, claim_map: [...], provider: "dataweave", model_used: null}
output application/java

var analysis   = if (payload.analysis      is Object) payload.analysis      else {}
var verdicts   = if (payload.claim_verdicts is Array) payload.claim_verdicts else []
var seller     = if (payload.seller_config  is Object) payload.seller_config  else {}
var readings   = if (analysis.readings      is Object) analysis.readings      else {}
var action     = (analysis.action     default "skip")  as String
var reason     = (analysis.reason     default "")      as String
var whatWould  = (analysis.what_would_change default "") as String

// Index verdicts by signal name for fast lookup.
var bySignal = verdicts reduce ((v, acc = {}) ->
  if (v.signal != null) acc ++ {(v.signal as String): v}
  else acc
)

// Classify each reading as an assertion or question based on verdict.
// A reading is a question when no verdict supports it (all matching verdicts are unsupported/unverifiable).
fun readingVerdict(claimType) = do {
  var matching = verdicts filter ((v) -> v.claim_type == "signal" or v.claim_type == "evidence_against")
  var worst = if (not isEmpty(matching filter ((v) -> v.verdict == "unsupported"))) "unsupported"
              else if (not isEmpty(matching filter ((v) -> v.verdict == "unverifiable"))) "unverifiable"
              else if (not isEmpty(matching filter ((v) -> v.verdict == "supported")))    "supported"
              else "unverifiable"
  ---
  worst
}

// Timing claim: assertion if timing=hot and no unsupported signal verdicts; question otherwise.
var timingVerdict = do {
  var sigVerdicts = verdicts filter ((v) -> v.claim_type == "signal")
  var anyUnsupported = not isEmpty(sigVerdicts filter ((v) -> v.verdict == "unsupported"))
  ---
  if (readings.timing == "hot" and not anyUnsupported) "supported"
  else if (readings.timing == "unknown")                "unverifiable"
  else if (anyUnsupported)                              "unsupported"
  else "unverifiable"
}

// Fit claim: always from deterministic ICP score — treat as supported unless coverage is thin.
var fitVerdict = if (readings.coverage == "sufficient") "supported" else "unverifiable"

// Relationship claim: supported when type is known and not "none".
var relVerdict = if (readings.relationship != "none") "supported" else "unverifiable"

// Build the claim_map: one entry per material draft sentence.
var claimMap = [
  {
    sentence:     "Fit: " ++ (readings.fit default "unknown"),
    claim_type:   "fit",
    "type":         if (fitVerdict == "supported") "assertion" else "question",
    verdict:      fitVerdict,
    evidence_ids: (verdicts filter ((v) -> v.claim_type == "signal" and v.verdict == "supported") map ((v) -> v.signal)) as Array
  },
  {
    sentence:     "Timing: " ++ (readings.timing default "unknown"),
    claim_type:   "timing",
    // An assertion only when timing is confirmed by a supported signal verdict.
    "type":         if (timingVerdict == "supported") "assertion" else "question",
    verdict:      timingVerdict,
    evidence_ids: (verdicts filter ((v) -> v.verdict == "supported") map ((v) -> v.signal)) as Array
  },
  {
    sentence:     "Coverage: " ++ (readings.coverage default "thin"),
    claim_type:   "coverage",
    "type":         if (fitVerdict == "supported") "assertion" else "question",
    verdict:      fitVerdict,
    evidence_ids: []
  },
  {
    sentence:     "Action: " ++ action ++ " — " ++ reason,
    claim_type:   "action",
    // Action is an assertion only when neither fit nor timing is unsupported.
    "type":         if (timingVerdict == "unsupported" or fitVerdict == "unverifiable") "question" else "assertion",
    verdict:      if (timingVerdict == "unsupported") "unsupported" else fitVerdict,
    evidence_ids: (verdicts filter ((v) -> v.verdict == "supported") map ((v) -> v.signal)) as Array
  }
]

// Safety invariant: no assertion may map to an unsupported verdict.
// Any violation is converted to a question here as the final safeguard.
var safeClaimMap = claimMap map ((entry) ->
  if ((entry."type" == "assertion") and (entry.verdict == "unsupported"))
    entry ++ {"type": "question"}
  else entry
)

---
{
  draft_context: {
    action:            action,
    reason:            reason,
    what_would_change: whatWould,
    seller:            (seller.name default null)
  },
  claim_map:  safeClaimMap,
  provider:   "dataweave",
  model_used: null
}
