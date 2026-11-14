%dw 2.0
// One safe INFO/WARN log line for discover (0.7.1: all log text built here, every value guarded).
// vars.logEvent picks the line. Only codes, counts, statuses and field NAMES are logged; never bodies, headers, keys or company data.
output text/plain
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Any value as short text: null -> "none", unreadable -> "?".
fun s(v) = if (v == null) "none" else (try(() -> v as String).result default "?")
// Size of a list, 0 for anything else.
fun n(v) = if (v is Array) sizeOf(v) else 0
// The provider's result and its shape facts.
var pr = vars.providerResult default {}
// The event name.
var ev = (vars.logEvent default "unknown") as String
// The line's text before the correlation id.
var line =
  // Request arrived.
  if (ev == "received") "ARIA discover received"
  // Refused before calling the provider.
  else if (ev == "refused") "ARIA discover refused, status=" ++ s(vars.discoverOutcome.status) ++ ", error=" ++ s(vars.discoverOutcome.error)
  // Cache hit.
  else if (ev == "cache_hit") "ARIA discover cache hit"
  // Budget guard said no.
  else if (ev == "budget_refused") "ARIA discover refused by budget, allowed=" ++ s(vars.budgetCheck.allowed) ++ ", used=" ++ s(vars.budgetCheck.used)
  // Provider answered (shape facts help check Clay's real reply shape).
  else if (ev == "provider") "ARIA company search provider=" ++ s(vars.discoverConfig.provider) ++ ", ok=" ++ s(pr.ok) ++ ", status=" ++ s(vars.clayStatus) ++ ", error=" ++ s(pr.error)
    ++ ", rows=" ++ s(pr.resultsReturned) ++ ", rows_key=" ++ s(pr.shape.rows_key) ++ ", top_keys=" ++ s(pr.shape.top_keys) ++ ", first_row_fields=" ++ s(pr.shape.first_row_fields)
    ++ ", source_type=" ++ s(pr.shape.source_type) ++ ", has_more=" ++ s(pr.shape.has_more) ++ ", exhaustion_reason=" ++ s(pr.shape.exhaustion_reason) ++ ", quota_remaining=" ++ s(pr.quota.remaining)
  // Provider failed.
  else if (ev == "provider_failed") "ARIA discover provider failed, error=" ++ s(pr.error) ++ ", status=" ++ s(vars.clayStatus)
  // Candidates built.
  else if (ev == "candidates") "ARIA discover candidates=" ++ s(n(vars.discoverCandidates.candidates)) ++ ", dropped_no_domain=" ++ s(vars.discoverCandidates.dropped_no_domain) ++ ", excluded=" ++ s(vars.discoverCandidates.excluded)
  // Why lines step.
  else if (ev == "why") "ARIA discover why lines, status=" ++ s(vars.whyModelStatus) ++ ", result=" ++ s(vars.whyRead.status default vars.whyStatusCode) ++ ", parse_error=" ++ s(vars.whyRead.parse_error)
  // Scored and ranked.
  else if (ev == "scored") "ARIA discover scored, provider=" ++ s(vars.discoverConfig.provider) ++ ", candidates=" ++ s(n(vars.discoverCandidates.candidates)) ++ ", results=" ++ s(n(vars.discoverRows))
  // Finished.
  else if (ev == "done") "ARIA discover done, status=" ++ s(vars.discoverOutcome.status) ++ ", error=" ++ s(vars.discoverOutcome.error default "none")
  // Anything else.
  else "ARIA discover event=" ++ ev
---
line ++ ", correlation_id=" ++ correlationId
