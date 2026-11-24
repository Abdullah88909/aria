%dw 2.0
// AC-114: build 0-3 deterministic follow-up search queries from Phase 1 signal results.
// Follow-up rules: funding fired → 1 follow-up; hiring_surge fired → 1 follow-up; news_mentions fired → 1 follow-up. Max 3 total.
// Input: vars.pipelineSignalsResult (from buying_signals tool), vars.signalSpecs (has .company field)
// Output: array of search spec objects (0–3 entries), each with {query, signal_type}
output application/java
import take from dw::core::Arrays

var sigs    = if (vars.pipelineSignalsResult.signals is Array) vars.pipelineSignalsResult.signals else []
var company = if (vars.signalSpecs.company is String) vars.signalSpecs.company as String
              else if (vars.pipelineAccountDomain is String) vars.pipelineAccountDomain as String
              else "this company"

// Which Phase 1 signals fired?
fun signalFired(name) = not isEmpty(sigs filter ((s) -> (s.signal default "") == name and (s.status default "") == "detected"))

// Deterministic follow-up queries (AC-114 assumption 3).
var fundingFollowup   = if (signalFired("funding"))
  [{query: company ++ " funding use of funds expansion plans", signal_type: "followup_funding"}]
  else []
var hiringFollowup    = if (signalFired("hiring_surge"))
  [{query: company ++ " VP Sales Director Operations hiring",  signal_type: "followup_hiring"}]
  else []
var newsFollowup      = if (signalFired("news_mentions"))
  [{query: company ++ " latest announcement strategy",         signal_type: "followup_news"}]
  else []

// Combine; priority order funding > hiring > news; cap at 3.
var allFollowups = fundingFollowup ++ hiringFollowup ++ newsFollowup
---
// take handles the empty-list case safely (no null from range slice).
take(allFollowups, 3)
