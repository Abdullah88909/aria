%dw 2.0
// AC-096 (AI analysis path): build a single-turn, no-tools model request for structured account analysis.
// The model receives the research_pack and returns JSON with readings, action, reason, what_would_change.
// Input: payload = research_pack {account, icp_result, signals_result, relationship, evidence_against, ...}
// Output: Anthropic Messages API request body (tool_choice: none, single user message).
output application/json

var pack     = if (payload is Object) payload else {}
var acct     = if (pack.account      is Object) pack.account      else {}
var icp      = if (pack.icp_result   is Object) pack.icp_result   else {}
var sigs     = if (pack.signals_result is Object) pack.signals_result else {}
var rel      = if (pack.relationship is Object) pack.relationship else {}
var ea       = if (pack.evidence_against is Array) pack.evidence_against else []
var sigList  = if (sigs.signals      is Array) sigs.signals else []
var summary  = if (sigs.summary      is Object) sigs.summary else {}
// AC-154: Apollo enrichment — up to 3 contacts (name + title only) and up to 10 tech stack names.
var contacts  = if (pack.contacts   is Array) ((pack.contacts   default []) filter ((c, i) -> i < 3))  else []
var techStack = if (pack.tech_stack is Array) ((pack.tech_stack default []) filter ((t, i) -> i < 10)) else []
// Format as prompt lines; omit sections when lists are empty.
var contactsText  = if (isEmpty(contacts))  null
  else "Contacts (decision-makers):\n" ++ (contacts map ((c) -> "- " ++ ((c.name default "unknown") as String) ++ ", " ++ ((c.title default "unknown") as String)) joinBy "\n")
var techStackText = if (isEmpty(techStack)) null
  else "Tech stack: " ++ (techStack map ((t) -> (t default "") as String) joinBy ", ")

// Format evidence_against for the prompt.
var eaText = if (isEmpty(ea)) "None detected."
  else (ea map ((e) -> "- " ++ (e."type" default "unknown") ++ ": " ++ (e.detail default "")) joinBy "\n")

// Format detected signals.
var detectedSigs = sigList filter ((s) -> s.status == "detected")
var sigsText = if (isEmpty(detectedSigs)) "No signals detected."
  else (detectedSigs map ((s) ->
    "- " ++ (s.signal default "unknown") ++ ": " ++ (s.evidence default "") ++
    (if (s.age_days is Number) " (age_days: " ++ (s.age_days as String) ++ ")" else "") ++
    (if (s.event_date is String) " [event: " ++ s.event_date ++ "]" else "") ++
    (if (s.pub_date  is String) " [pub: "   ++ s.pub_date   ++ "]" else ""))
  joinBy "\n")

---
{
  model: p('pipeline.ai.model') default p('ai.model'),
  max_tokens: 512,
  stream: false,
  system: "You are ARIA's analysis step. Given a structured research pack for one prospect account, produce a decision in valid JSON. Your JSON must have exactly these keys: readings (object with fit, timing, coverage, relationship), evidence_against (array), action (string), reason (string), what_would_change (string). Actions: contact, research, watch, skip, hand_to_owner. Fit values: strong, mid, weak, unknown. Timing values: hot, warm, none, unknown. Coverage values: sufficient, thin. Relationship values: none, customer, open_opportunity, owned_and_active, opted_out. Reply with ONLY the JSON object, no markdown, no explanation.",
  // No tools in this request; omit tool_choice entirely (Anthropic rejects tool_choice without a tools array).
  messages: [{
    role: "user",
    content: "Analyse this prospect account and return your decision as JSON.\n\n"
      ++ "Account: " ++ (acct.name default "unknown") ++ "\n"
      ++ "ICP tier: " ++ (icp.tier default "D") ++ "  data_coverage: " ++ (icp.data_coverage default 0 as String) ++ "%\n"
      ++ "Signals status: " ++ (sigs.status default "unknown") ++ "  total_strength: " ++ ((summary.total_strength default 0) as String) ++ "\n"
      ++ "Detected signals:\n" ++ sigsText ++ "\n"
      ++ "Relationship: " ++ (rel."type" default "none") ++ "\n"
      ++ "Evidence-against:\n" ++ eaText ++ "\n"
      // AC-154: Apollo sections only when data is present.
      ++ (if (contactsText  != null) "\n" ++ contactsText  ++ "\n" else "")
      ++ (if (techStackText != null) "\n" ++ techStackText ++ "\n" else "")
      ++ "\nReturn only the JSON decision object."
  }]
}
