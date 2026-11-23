%dw 2.0
// AC-081: build the ARIA_Recommendation__c payload after a crm-sync run.
// Inlines decision-readings, decision-action, decision-flip and recommendation-route logic
// (DataWeave has no imports; each file is tested standalone via aria-dwtest.py).
// Input: vars.briefFit (ICP result), vars.briefTiming (signals result),
//        vars.crmRelationship ({type, owner?}), vars.accountSave ({id}), correlationId
// Output: one ARIA_Recommendation__c record map.
output application/java

// --- Fit (from ICP result, mirrors decision-readings.dwl) ---
var f            = vars.briefFit default {}
var dataCoverage = if (f.data_coverage is Number) f.data_coverage else 0
var tier         = if (f.tier is String) f.tier else "D"
var fit          = if (dataCoverage < 40) "unknown"
                   else if (tier == "A") "strong"
                   else if (tier == "B") "mid"
                   else "weak"
var coverage     = if (dataCoverage >= 60) "sufficient" else "thin"

// --- Timing (from signals result, mirrors decision-readings.dwl) ---
var t             = vars.briefTiming default {}
// summary sub-object (signals-tool-result.dwl) or fallback direct field.
var totalStrength = if ((t.summary is Object) and (t.summary.total_strength is Number)) t.summary.total_strength
                   else if (t.total_strength is Number) t.total_strength
                   else 0
// Signals ran if there is no clay_error and at least one signal is present.
var signalsRan    = (t.clay_error == null) and (not isEmpty(t.signals default []))
var timing        = if (not signalsRan)   "unknown"
                   else if (totalStrength >= 6) "hot"
                   else if (totalStrength >= 3) "warm"
                   else "none"

// --- Relationship (from crm-relationship.dwl result) ---
var rel          = vars.crmRelationship default {"type": "none"}
var relationship = (rel."type" default "none") as String

// --- Evidence-against items from signal-event-check and signal-disqualifier-check ---
var evidenceAgainst   = if (vars.briefEvidenceAgainst is Array) vars.briefEvidenceAgainst else []
// Pre-computed flags stored on the record so Apex recomputeAfterCorrection can read them back.
var disqualifierHit   = not isEmpty(evidenceAgainst filter ((e) -> e."type" == "disqualifier_hit"))
var buyingUnclear     = not isEmpty(evidenceAgainst filter ((e) -> ["entity_ambiguity", "franchise_authority"] contains e."type"))

// --- Action decision (mirrors decision-action.dwl; hand_to_owner maps to Contact) ---
// ea is explicit so flips can pass a modified copy (e.g. [] to simulate cleared disqualifiers).
fun decide(f2, t2, rel2, cov2, ea) = do {
  var disq    = not isEmpty(ea filter ((e) -> e."type" == "disqualifier_hit"))
  var unclear = not isEmpty(ea filter ((e) -> ["entity_ambiguity", "franchise_authority"] contains e."type"))
  ---
  if (["customer", "open_opportunity", "owned_and_active"] contains rel2) "contact"
  else if ((rel2 == "contact_opted_out") or disq) "skip"
  else if ((cov2 == "thin") or unclear) "research"
  else if ((["strong", "mid"] contains f2) and (t2 == "hot") and (cov2 == "sufficient") and (isEmpty(ea))) "contact"
  else if (["strong", "mid"] contains f2) "watch"
  else "skip"
}
var action = decide(fit, timing, relationship, coverage, evidenceAgainst)

// Map to Salesforce ARIAAction global value set (Contact/Research/Watch/Skip).
var sfAction = if (action == "contact")  "Contact"
               else if (action == "research") "Research"
               else if (action == "watch")    "Watch"
               else "Skip"

// --- Route (mirrors recommendation-route.dwl) ---
var route = if (action == "contact") (
    if (relationship == "none")               "cold_outreach"
    else if (relationship == "contact_opted_out") "none"
    else "warm_intro"
  )
  else if (action == "research") "research_only"
  else "none"

// --- What would change (mirrors decision-flip.dwl) ---
var flips = [
  {assumption: "fit",          flipped_to: "strong",            alt: decide("strong", timing,  relationship,       "sufficient", evidenceAgainst)},
  {assumption: "timing",       flipped_to: "hot",               alt: decide(fit,      "hot",   relationship,       coverage,     evidenceAgainst)},
  {assumption: "coverage",     flipped_to: "sufficient",        alt: decide(fit,      timing,  relationship,       "sufficient", evidenceAgainst)},
  {assumption: "relationship", flipped_to: "open_opportunity",  alt: decide(fit,      timing,  "open_opportunity", coverage,     evidenceAgainst)},
  {assumption: "relationship", flipped_to: "contact_opted_out", alt: decide(fit,      timing,  "contact_opted_out", coverage,    evidenceAgainst)},
  // If all disqualifiers cleared, would the action change?
  {assumption: "evidence_against", flipped_to: "disqualifiers_cleared", alt: decide(fit, timing, relationship, coverage, [])}
]
var changing        = flips filter ((fl) -> fl.alt != action)
var whatWouldChange = if (isEmpty(changing)) "No single assumption change would alter the action."
  else (changing map ((fl) -> "If " ++ fl.assumption ++ " were " ++ fl.flipped_to ++ " → " ++ fl.alt)) joinBy "\n"

// --- Timestamp ---
var runAt = now() as String {format: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"}
---
{
  Account__c:           vars.accountSave.id,
  Fit__c:               fit,
  Timing__c:            timing,
  Evidence_Coverage__c: coverage,
  Relationship__c:      relationship,
  Action__c:            sfAction,
  Route__c:             route,
  What_Would_Change__c:      whatWouldChange,
  Disqualifier_Hit__c:       disqualifierHit,
  Buying_Authority_Unclear__c: buyingUnclear,
  Run_At__c:                 runAt,
  Run_Id__c:                 correlationId
}
