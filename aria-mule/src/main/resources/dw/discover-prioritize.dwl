%dw 2.0
output application/java
import try from dw::Runtime
// Accept interpretations only for the supplied account, observation and seller preference.
var preferences = vars.icp.intent.signals default []
var notes = vars.whyRead.observations default {}
fun annotate(s, candidates) = do {
  var suggestions = if (candidates is Array) candidates else []
  var note = (suggestions filter ((n) -> n is Object and n.signal == s.signal and n.reason is String and (not isEmpty(trim(n.reason))) and n.quote is String and sizeOf(trim(n.quote)) >= 8 and ((s.evidence default "") contains n.quote)))[0]
  var observed = try(() -> (s.as_of as String)[0 to 9] as Date).result default null
  var dated = observed != null and observed <= (now() as Date) and ((s.source_url default "") matches /^https?:\/\/.+/)
  var priority = if (dated and s.status == "detected" and (note.preference is String) and (preferences contains note.preference)) note.preference else null
  ---
  s ++ {priority: priority, relevance: if (note == null or (note.preference != null and priority == null)) null else note.reason[0 to 199]}
}
var reviewed = (vars.discoverRows default []) map ((r) -> do {
  var observations = (r.observations default []) map ((s) -> annotate(s, notes[r.domain] default []))
  var matches = distinctBy((observations filter ((s) -> s.priority != null)), ((s) -> s.priority))
  ---
  (r - "observations") ++ {observations: observations, priority_matches: sizeOf(matches)}
})
// Fit first, then matched seller priorities. For ties use activity strength and domain.
var ranked = reviewed orderBy $.domain orderBy (-($.signal_strength default 0)) orderBy (-$.priority_matches) orderBy (-($.score default -1))
---
ranked filter ((r,i) -> i < (vars.discoverRequest.limit default 25))
