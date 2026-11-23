%dw 2.0
// AC-096/098: stateless analysis step — derives the four readings and action from a research_pack.
// DataWeave has no imports; decision logic is inlined here (mirrors crm-recommendation.dwl).
// Input: payload = research_pack {icp_result, signals_result, relationship, evidence_against, ...}
// Output: {readings, action, reason, what_would_change, latency_ms: null, provider: "dataweave", model_used: null}
output application/java

// --- ICP / fit ---
var icp         = if (payload.icp_result is Object) payload.icp_result else {}
var dataCov     = if (icp.data_coverage is Number) icp.data_coverage else 0
var tier        = if (icp.tier is String) icp.tier else "D"
var fit         = if (dataCov < 40)     "unknown"
                  else if (tier == "A") "strong"
                  else if (tier == "B") "mid"
                  else "weak"
var coverage    = if (dataCov >= 60) "sufficient" else "thin"

// --- Signals / timing ---
var sr          = if (payload.signals_result is Object) payload.signals_result else {}
var summary     = if (sr.summary is Object) sr.summary else {}
var sigStatus   = (sr.status default "unknown") as String
var totalStr    = if (summary.total_strength is Number) summary.total_strength else 0
var timing      = if (sigStatus != "ran")     "unknown"
                  else if (totalStr >= 6) "hot"
                  else if (totalStr >= 3) "warm"
                  else "none"

// --- Relationship ---
var relObj      = if (payload.relationship is Object) payload.relationship else {}
var relationship = (relObj."type" default "none") as String
var owner       = if (relObj.owner is String) relObj.owner else null

// --- Evidence-against ---
var ea          = if (payload.evidence_against is Array) payload.evidence_against else []

// --- Action (six rules, first match wins) ---
fun decide(f, t, rel, cov, evAgainst) = do {
  var disq    = not isEmpty(evAgainst filter ((e) -> e."type" == "disqualifier_hit"))
  // entity_ambiguity and buying_authority_unclear hard-block contact for any fit level.
  // franchise_authority blocks contact on mid-fit accounts (buying entity TBD) but NOT on strong-fit
  // accounts — the rep verifies franchise structure during outreach.
  var unclear = not isEmpty(evAgainst filter ((e) ->
    (["entity_ambiguity", "buying_authority_unclear"] contains e."type") or
    (e."type" == "franchise_authority" and f != "strong")
  ))
  ---
  if (["customer", "open_opportunity", "owned_and_active"] contains rel) "hand_to_owner"
  else if ((rel == "opted_out") or disq)                                  "skip"
  // unclear authority or entity on a viable prospect → research first
  else if (unclear and (["strong", "mid"] contains f))                    "research"
  // strong fit but thin data → research to fill the gap, don't skip a good account
  else if ((cov == "thin") and (f == "strong"))                           "research"
  // mid fit + thin coverage + no buying signals → missing key data, investigate before watching
  else if ((cov == "thin") and (f == "mid") and (t == "none"))            "research"
  // hot signal + sufficient data → contact (strong/mid only; rep verifies soft warnings)
  else if ((["strong", "mid"] contains f) and (t == "hot") and (cov == "sufficient")) "contact"
  else if (["strong", "mid"] contains f)                                  "watch"
  else "skip"
}
var action = decide(fit, timing, relationship, coverage, ea)

// --- Reason ---
var firstEa  = if (isEmpty(ea)) null else ea[0]
var reason =
  if (action == "hand_to_owner")
    "Route to owner" ++ (if (owner != null) ": " ++ (owner as String) else "")
  else if (action == "skip" and relationship == "opted_out")
    "Contact opted out of outreach"
  else if (action == "skip" and not isEmpty(ea filter ((e) -> e."type" == "disqualifier_hit")))
    "Disqualifier confirmed: " ++ ((ea filter ((e) -> e."type" == "disqualifier_hit"))[0].detail default "disqualifier hit")
  else if (action == "skip")
    "Fit " ++ fit ++ " — does not meet contact threshold"
  else if (action == "research" and not isEmpty(ea filter ((e) -> ["entity_ambiguity", "buying_authority_unclear"] contains e."type")))
    "Buying authority or entity unclear — most important unknown: " ++ (firstEa."type" default "fit criteria")
  else if (action == "research")
    "Strong fit but data coverage thin — research to fill gaps"
  else if (action == "contact")
    "Fit " ++ fit ++ ", timing hot, coverage sufficient"
  else // watch
    "Fit " ++ fit ++ " but timing " ++ timing ++ " — would move to contact on a hot signal"

// --- What would change (flip each dimension once) ---
var flips = [
  {assumption: "fit",           flipped_to: "strong",            alt: decide("strong",  timing,              relationship,          "sufficient", ea)},
  {assumption: "timing",        flipped_to: "hot",               alt: decide(fit,        "hot",               relationship,          coverage,     ea)},
  {assumption: "coverage",      flipped_to: "sufficient",        alt: decide(fit,        timing,              relationship,          "sufficient", ea)},
  {assumption: "relationship",  flipped_to: "open_opportunity",  alt: decide(fit,        timing,              "open_opportunity",    coverage,     ea)},
  {assumption: "relationship",  flipped_to: "opted_out",         alt: decide(fit,        timing,              "opted_out",           coverage,     ea)},
  {assumption: "evidence_against", flipped_to: "disqualifiers_cleared", alt: decide(fit, timing,             relationship,          coverage,     [])}
]
var changing        = flips filter ((fl) -> fl.alt != action)
var whatWouldChange = if (isEmpty(changing)) "No single assumption change would alter the action."
  else (changing map ((fl) -> "If " ++ fl.assumption ++ " were " ++ fl.flipped_to ++ " → " ++ fl.alt)) joinBy "\n"

---
{
  readings: {
    fit:              fit,
    timing:           timing,
    coverage:         coverage,
    relationship:     relationship,
    evidence_against: ea
  },
  // Salesforce-mapped action (Contact/Research/Watch/Skip/hand_to_owner).
  action:            action,
  reason:            reason,
  what_would_change: whatWouldChange,
  // Pipeline step metadata (latency is set by the caller in ask.xml; model_used is null for deterministic steps).
  provider:   "dataweave",
  model_used: null
}
