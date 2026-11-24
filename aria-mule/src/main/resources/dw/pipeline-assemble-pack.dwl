%dw 2.0
// AC-096: assemble a research_pack from tool results captured during the ask loop.
// Called after the agentic loop completes, before pipeline-analysis.dwl.
// Input: vars.pipelineIcpResult (from icp_score tool), vars.pipelineSignalsResult (from buying_signals tool),
//        vars.sources (web addresses gathered), vars.toolsUsed (tool names + queries), vars.usage (token totals)
// Output: research_pack {account, icp_result, signals_result, relationship, evidence_against, source_passages, tools_used, usage}
output application/java

var icp  = if (vars.pipelineIcpResult  is Object) vars.pipelineIcpResult  else {}
var sigs = if (vars.pipelineSignalsResult is Object) vars.pipelineSignalsResult else {}

// Derive icp_result fields from the tool result.
var icpResult = {
  tier:          if (icp.tier is String)         icp.tier         else "D",
  data_coverage: if (icp.data_coverage is Number) icp.data_coverage else 0,
  missing_data:  if (icp.missing_data is Array)  icp.missing_data else [],
  score:         if (icp.score is Number)         icp.score         else 0
}

// Derive signals_result: signals array + summary + status flag.
var signalsResult = {
  signals: if (sigs.signals is Array) sigs.signals else [],
  summary: if (sigs.summary is Object) sigs.summary else {total_strength: 0, detected_count: 0},
  // Status: "ran" when we have a signals result; "skipped" when buying_signals was not called.
  status: if (sigs.signals is Array) "ran" else "skipped"
}

// Source passages from web_search calls (vars.sources contains URLs; snippets are in toolsUsed queries).
var sourcePaths = if (vars.sources is Array)
  (vars.sources map ((u) -> {url: (u as String), title: null, snippet: null, age_days: null}))
  else []

// Evidence-against: populated by signal-event-check + signal-disqualifier-check in ask.xml
// before this script runs. Falls back to [] if the checks were skipped.
var evidenceAgainst = if (vars.pipelineEvidenceAgainst is Array) vars.pipelineEvidenceAgainst else []

// Account from ICP result domain/company fields.
var account = {
  name:    if (icp.company.name is String) icp.company.name else (icp.domain default null),
  domain:  if (icp.domain is String) icp.domain else null,
  country: if (icp.company.location is String) icp.company.location else null
}

---
{
  account:        account,
  icp_result:     icpResult,
  signals_result: signalsResult,
  // Relationship is not available from the ask loop (CRM read is in crm.xml); default to none.
  relationship:   {"type": "none", owner: null},
  evidence_against: evidenceAgainst,
  source_passages:  sourcePaths,
  tools_used:     if (vars.toolsUsed is Array) vars.toolsUsed else [],
  usage:          if (vars.usage is Object) vars.usage else {input_tokens: 0, output_tokens: 0}
}
