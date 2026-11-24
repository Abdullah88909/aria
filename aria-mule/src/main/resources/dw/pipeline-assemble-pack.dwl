%dw 2.0
// AC-096: assemble a research_pack from tool results captured during the ask loop.
// Called after the agentic loop completes, before pipeline-analysis.dwl.
// Input: vars.pipelineIcpResult (from icp_score tool), vars.pipelineSignalsResult (from buying_signals tool),
//        vars.sources (web addresses gathered), vars.toolsUsed (tool names + queries), vars.usage (token totals)
// Output: research_pack {account, icp_result, signals_result, relationship, evidence_against, source_passages, tools_used, usage}
output application/java

var icp    = if (vars.pipelineIcpResult    is Object) vars.pipelineIcpResult    else {}
var sigs   = if (vars.pipelineSignalsResult is Object) vars.pipelineSignalsResult else {}
// AC-125: Apollo enrichment result (contacts + tech_stack); may be absent in ask-loop path.
var apollo = if (vars.pipelineApolloResult is Object) vars.pipelineApolloResult else {contacts: [], tech_stack: []}
// AC-130: Maps location result; null means Maps was not called.
var maps   = if (vars.pipelineMapsResult   is Object) vars.pipelineMapsResult   else null

// Derive icp_result fields from the tool result.
var icpResult = {
  tier:          if (icp.tier is String)         icp.tier         else "D",
  data_coverage: if (icp.data_coverage is Number) icp.data_coverage else 0,
  missing_data:  if (icp.missing_data is Array)  icp.missing_data else [],
  score:         if (icp.score is Number)         icp.score         else 0
}

// AC-130: convert Maps result to a location_expansion signal entry in the signals array shape.
// Strength thresholds: strong=3, moderate=2, weak=1, not_available=0.
fun mapsStrengthNum(s) = if (s == "strong") 3 else if (s == "moderate") 2 else if (s == "weak") 1 else 0
var locationSignal = if (maps != null and maps.location_count > 0) [{
  signal:    "location_expansion",
  status:    "detected",
  strength:  mapsStrengthNum(maps.strength default "not_available"),
  evidence:  ((maps.location_count as String) ++ " locations found via Google Maps"),
  source_url: null,
  date:       null
}] else []

// Derive signals_result: signals array + summary + status flag.
// When Maps returned a location signal, add it only if it doesn't already exist (Maps takes precedence).
var baseSignals = if (sigs.signals is Array) sigs.signals else []
var filteredSignals = if (not isEmpty(locationSignal))
  // Drop any existing location_expansion from buying_signals so Maps takes precedence.
  (baseSignals filter ((s) -> s.signal != "location_expansion"))
  else baseSignals
var mergedSignals = filteredSignals ++ locationSignal
var signalsResult = {
  signals: mergedSignals,
  summary: if (sigs.summary is Object) sigs.summary else {total_strength: 0, detected_count: 0},
  // Status: "ran" when we have a signals result; "skipped" when buying_signals was not called.
  status: if (sigs.signals is Array) "ran" else "skipped"
}

// Today as ISO-8601 date string for fetch_date on new source passages.
var fetchDate = now() as String {format: "yyyy-MM-dd"}
// Max snippet length per AC-115.
var maxSnippet = 400
fun snip(s) = do { var t = (s default "") as String --- if (sizeOf(t) > maxSnippet) t[0 to (maxSnippet - 1)] else t }

// Source passages from Phase 1 signal searches (vars.signalSearches with signal_type per key).
var ssearches = vars.signalSearches default {}
fun signalPaths(key, res) = if ((res.ok default false) and (res.results is Array))
  (res.results filter ((r) -> r is Object)) map ((r) -> {
    url:         if (r.url     is String) r.url     as String else "",
    title:       if (r.title   is String) r.title   as String else null,
    snippet:     snip(if (r.snippet is String) r.snippet as String else null),
    age_days:    null,
    signal_type: key,
    fetch_date:  fetchDate
  })
  else []

var signalSourcePaths =
  signalPaths("news",       ssearches.news       default {ok: false}) ++
  signalPaths("funding",    ssearches.funding    default {ok: false}) ++
  signalPaths("hiring",     ssearches.hiring     default {ok: false}) ++
  signalPaths("tech",       ssearches.tech       default {ok: false}) ++
  signalPaths("careers",    ssearches.careers    default {ok: false}) ++
  signalPaths("leadership", ssearches.leadership default {ok: false})

// Source passages from Phase 2 follow-up searches (each element has {ok, results, signal_type}).
var followupSearches = if (vars.signalFollowupSearches is Array) vars.signalFollowupSearches else []
var followupSourcePaths = (followupSearches flatMap ((fs) ->
  if ((fs.ok default false) and (fs.results is Array))
    ((fs.results filter ((r) -> r is Object)) map ((r) -> {
      url:         if (r.url   is String) r.url   as String else "",
      title:       if (r.title is String) r.title as String else null,
      snippet:     snip(if (r.snippet is String) r.snippet as String else null),
      age_days:    null,
      signal_type: (fs.signal_type default "followup_news"),
      fetch_date:  fetchDate
    }))
  else []
))

// Legacy ask-loop sources (URL strings): kept for backward compatibility; signal_type null.
var askSourcePaths = if (vars.sources is Array)
  (vars.sources map ((u) -> {url: (u as String), title: null, snippet: null, age_days: null, signal_type: null, fetch_date: fetchDate}))
  else []

// Combined: signal passages + follow-up passages + legacy ask-loop passages.
var sourcePaths = signalSourcePaths ++ followupSourcePaths ++ askSourcePaths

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
  usage:          if (vars.usage is Object) vars.usage else {input_tokens: 0, output_tokens: 0},
  // AC-125: decision-maker contacts from Apollo (empty list when Apollo not configured).
  contacts:   if (apollo.contacts is Array) apollo.contacts else [],
  // AC-125: tech stack — Apollo names when available, else empty (Tavily tech_gaps has no names).
  tech_stack: if (apollo.tech_stack is Array) apollo.tech_stack else []
}
