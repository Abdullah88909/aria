%dw 2.0
// AC-107: map the pipeline action to a one-line next step a rep can act on immediately.
// Input: payload = {action, reason, readings: {evidence_against, ...}, buyer_role, account_name}
// Output: {next_step: String}
output application/java

var action     = (payload.action      default "skip") as String
var reason     = (payload.reason      default "") as String
var buyerRole  = payload.buyer_role   default null
var acctName   = (payload.account_name default "this account") as String
var ea         = if (payload.readings.evidence_against is Array) payload.readings.evidence_against else []

// Humanise an evidence_against type for display in the next step.
fun humanise(eaType: String) =
  if (eaType == "buying_authority_unclear") "buying authority"
  else if (eaType == "entity_ambiguity")    "entity identity"
  else if (eaType == "franchise_authority") "franchise structure"
  else if (eaType == "stale_signal")        "signal recency"
  else if (eaType == "disqualifier_hit")    "disqualifier flag"
  else lower(eaType replace /_/ with " ")

// First unknown from evidence_against, humanised; fallback to generic research prompt.
var firstUnknown = do {
  var first = ea[0]
  ---
  if (first != null) humanise((first."type" default "unknown") as String)
  else "fit and buying authority"
}

// Truncate reason to ≤ 10 words for skip summary.
var shortReason = do {
  var words = (trim(reason) splitBy " ") filter ((w) -> not isEmpty(w as String))
  ---
  if (sizeOf(words) <= 10) trim(reason)
  else ((words[0 to 9]) joinBy " ") ++ "…"
}

---
{
  next_step:
    if (action == "contact")
      "Send an introductory email" ++
        (if (buyerRole != null) " to the " ++ (buyerRole as String) ++ " at " ++ acctName
         else " to " ++ acctName)
    else if (action == "research")
      "Confirm " ++ firstUnknown ++ " before next contact"
    else if (action == "watch")
      "Set a 30-day reminder — revisit when a new buying signal appears"
    else if (action == "hand_to_owner")
      "Route to the account owner — do not send cold outreach"
    else // skip
      "Remove from active list — " ++ shortReason
}
