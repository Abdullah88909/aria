%dw 2.0
// AC-081: build the ARIA_Recommendation__c payload after a crm-sync run.
// AC-169: when vars.pipelineAnalysis is set (AI-driven), AI readings take precedence over DataWeave rules.
// DataWeave rules are always computed as fallback.
// Input: vars.briefFit, vars.briefTiming, vars.crmRelationship, vars.accountSave, vars.pipelineAnalysis?
// Output: one ARIA_Recommendation__c record map.
output application/java

// --- AI reasoning (AC-169): prefer AI readings when available and valid. ---
var ai           = if ((vars.pipelineAnalysis is Object) and (vars.pipelineAnalysis.action is String)) vars.pipelineAnalysis else null
var aiReadings   = if (ai != null and ai.readings is Object) ai.readings else null

// --- Fit (from ICP result, mirrors decision-readings.dwl) ---
var f            = vars.briefFit default {}
var dataCoverage = if (f.data_coverage is Number) f.data_coverage else 0
var tier         = if (f.tier is String) f.tier else "D"
// AC-149: data_coverage 0 with no briefFit means ICP data was absent, not a real weak score.
// Parens around each not-clause required: DW `not` has lower precedence than `or`.
var icpDataAbsent = (not (vars.briefFit is Object)) or (dataCoverage == 0 and (not (f.tier is String)))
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
// AC-150: signals API failed or returned no data — this is an absence of data, not a real "unknown" reading.
var signalsDataAbsent = (not (vars.briefTiming is Object)) or ((not signalsRan) and t.clay_error != null)
var timing        = if (not signalsRan)   "unknown"
                   else if (totalStrength >= 6) "hot"
                   else if (totalStrength >= 3) "warm"
                   else "none"
// AC-149/150: flag written to output so crm.xml can skip the Recommendation write.
var scoringDataMissing = icpDataAbsent or signalsDataAbsent

// --- Relationship (from crm-relationship.dwl result) ---
var rel          = vars.crmRelationship default {"type": "none"}
var relationship = (rel."type" default "none") as String

// --- Evidence-against items from signal-event-check and signal-disqualifier-check ---
var evidenceAgainst = if (vars.briefEvidenceAgainst is Array) vars.briefEvidenceAgainst else []

// --- Action decision (mirrors decision-action.dwl; hand_to_owner maps to Contact) ---
// ea is explicit so flips can pass a modified copy (e.g. [] to simulate cleared disqualifiers).
fun decide(f2, t2, rel2, cov2, ea) = do {
  var disq    = not isEmpty(ea filter ((e) -> e."type" == "disqualifier_hit"))
  var unclear = not isEmpty(ea filter ((e) -> ["entity_ambiguity", "franchise_authority"] contains e."type"))
  ---
  if (["customer", "open_opportunity", "owned_and_active"] contains rel2) "contact"
  // AC-151: "opted_out" aligns with decision-action.dwl and crm-relationship.dwl.
  else if ((rel2 == "opted_out") or disq) "skip"
  else if ((cov2 == "thin") or unclear) "research"
  else if ((["strong", "mid"] contains f2) and (t2 == "hot") and (cov2 == "sufficient") and (isEmpty(ea))) "contact"
  else if (["strong", "mid"] contains f2) "watch"
  else "skip"
}
var dwAction = decide(fit, timing, relationship, coverage, evidenceAgainst)
// AC-169: AI action takes precedence when pipeline analysis ran; DataWeave is fallback.
var allowedAiActions = ["contact", "research", "watch", "skip", "hand_to_owner"]
var aiAction  = if (ai != null) lower(ai.action default "") else null
var action    = if (aiAction != null and (allowedAiActions contains aiAction)) aiAction else dwAction

// Map to Salesforce ARIAAction global value set (Contact/Research/Watch/Skip).
var sfAction = if (action == "contact" or action == "hand_to_owner") "Contact"
               else if (action == "research") "Research"
               else if (action == "watch")    "Watch"
               else "Skip"

// --- Route (mirrors recommendation-route.dwl) ---
var route = if (action == "contact") (
    if (relationship == "none")        "cold_outreach"
    else if (relationship == "opted_out") "none"
    else "warm_intro"
  )
  else if (action == "research") "research_only"
  else "none"

// --- What would change: AI-generated explanation when available, else null (AC-137). ---
// When AI pipeline ran, vars.pipelineWhatWouldChange carries the model's plain-language text.
// In rules-only mode this variable is absent and the field is left null.
var whatWouldChange = if (vars.pipelineWhatWouldChange is String and sizeOf(vars.pipelineWhatWouldChange) > 0)
  vars.pipelineWhatWouldChange
  else null

// --- Why this moved: AI-generated explanation (AC-136). Null in rules mode. ---
// vars.pipelineWhyMoved set by pipeline-analysis-ai.xml; truncated to 500 chars.
var rawWhyMoved  = if (vars.pipelineWhyMoved is String and sizeOf(vars.pipelineWhyMoved) > 0) vars.pipelineWhyMoved else null
var whyMoved     = if (rawWhyMoved != null) (if (sizeOf(rawWhyMoved) > 500) rawWhyMoved[0 to 499] else rawWhyMoved) else null

// Salesforce's DateTime field expects a DateTime value, not a formatted string.
var runAt = now()
---
{
  Account__c:           vars.accountSave.id,
  // AC-169: prefer AI readings when available.
  Fit__c:               if (aiReadings != null and aiReadings.fit is String) aiReadings.fit else fit,
  Timing__c:            if (aiReadings != null and aiReadings.timing is String) aiReadings.timing else timing,
  Evidence_Coverage__c: if (aiReadings != null and aiReadings.coverage is String) aiReadings.coverage else coverage,
  Relationship__c:      relationship,
  Action__c:            sfAction,
  Route__c:             route,
  What_Would_Change__c: whatWouldChange,
  Run_At__c:            runAt,
  Run_Id__c:            correlationId,
  // AC-110: trace ID for end-to-end log correlation (text 36; matches X-Aria-Trace-ID response header).
  ARIA_Trace_ID__c:     correlationId,
  // AC-136: plain-language explanation of why the action changed; null in rules mode.
  ARIA_Why_Moved__c:    whyMoved,
  // AC-149/150: true when ICP or signals data was absent; crm.xml skips the SF write in this case.
  scoring_data_missing: scoringDataMissing
}
