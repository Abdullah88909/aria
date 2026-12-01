%dw 2.0
import first from dw::core::Strings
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
  s ++ {offer_link: (dated and s.status == "detected" and note.reason != null and note.related == true), priority: priority, relevance: if (note == null or (note.preference != null and priority == null)) null else first(trim(note.reason), 200)}
}
var reviewed = (vars.discoverRows default []) map ((r) -> do {
  var observations = (r.observations default []) map ((s) -> annotate(s, notes[r.domain] default []))
  var matches = distinctBy((observations filter ((s) -> s.priority != null)), ((s) -> s.priority))
  var proposed = (vars.whyRead.actions default {})[r.domain] default {}
  var supported = observations filter ((s) -> s.signal == proposed.trigger and (s.priority != null or s.offer_link))
  var hasReason = proposed.reason is String and (not isEmpty(trim(proposed.reason)))
  var action = if (r.qualification.status == "outside") "Skip"
    else if (r.qualification.status != "match") "Research"
    else if (hasReason and proposed.action == "Contact" and (not isEmpty(supported))) "Contact"
    else if (hasReason and (["Watch","Research"] contains proposed.action)) proposed.action
    else if (r.signals_status != "ran" or not isEmpty(r.missing_data default [])) "Research" else "Watch"
  var explanation = if (hasReason and proposed.action == action) first(trim(proposed.reason), 250)
    else if (action == "Research") if (r.qualification.status != "match") r.qualification.reason default "Qualification incomplete" else "Review the missing facts before choosing an outreach time."
    else "The search has not established an outreach trigger for this offer."
  ---
  (r - "observations") ++ {observations: observations, priority_matches: sizeOf(matches), action:action, action_reason:explanation}
})
// Fit first, then matched seller priorities. For ties use activity strength and domain.
var ranked = reviewed orderBy $.domain orderBy (-($.signal_strength default 0)) orderBy (-$.priority_matches) orderBy (-($.score default -1))
---
ranked filter ((r,i) -> i < (vars.discoverRequest.limit default 25))
