%dw 2.0
// For each flipable assumption, recompute the action and report flips that change it.
// Input: payload = {readings: {fit, timing, coverage, relationship, evidence_against}, action: String}
//        vars.owner = owner name when relevant, else null.
// Output: Array of {assumption, flipped_to, resulting_action} — empty when no flip changes the action.
// Note: action logic is inlined here (mirrors decision-action.dwl) to avoid import path issues in the test harness.
output application/java

// Inline action logic so the test harness can run this file standalone.
fun decideAction(r) = do {
  var fit        = (r.fit        default "unknown") as String
  var timing     = (r.timing     default "unknown") as String
  var coverage   = (r.coverage   default "thin")    as String
  var rel        = (r.relationship default "none")  as String
  var ea         = if (r.evidence_against is Array) r.evidence_against else []
  var hasDisqualifier = not isEmpty(ea filter ((e) -> e."type" == "disqualifier_hit"))
  var buyingUnclear   = not isEmpty(ea filter ((e) -> ["entity_ambiguity", "franchise_authority"] contains e."type"))
  ---
  if (["customer", "open_opportunity", "owned_and_active"] contains rel) "hand_to_owner"
  else if ((rel == "opted_out") or hasDisqualifier) "skip"
  else if ((coverage == "thin") or buyingUnclear) "research"
  else if ((["strong", "mid"] contains fit) and (timing == "hot") and (coverage == "sufficient") and (isEmpty(ea))) "contact"
  else if (["strong", "mid"] contains fit) "watch"
  else "skip"
}

var readings      = if (payload.readings is Object) payload.readings else {}
var currentAction = (payload.action default "") as String

// Build a copy of readings with one field overridden.
// Uses explicit field mapping to avoid DW's duplicate-key behaviour with ++.
fun withFit(r, v)          = {fit: v,       timing: r.timing,        coverage: r.coverage,   relationship: r.relationship, evidence_against: r.evidence_against}
fun withTiming(r, v)       = {fit: r.fit,   timing: v,               coverage: r.coverage,   relationship: r.relationship, evidence_against: r.evidence_against}
fun withRelationship(r, v) = {fit: r.fit,   timing: r.timing,        coverage: r.coverage,   relationship: v,              evidence_against: r.evidence_against}
fun withEa(r, newEa)       = {fit: r.fit,   timing: r.timing,        coverage: r.coverage,   relationship: r.relationship, evidence_against: newEa}

// Fixed-dimension flips: try the "best case" or "new discovery" value for fit, timing, and relationship.
var dimFlips = [
  {assumption: "fit",          flipped_to: "strong",           r: withFit(readings, "strong")},
  {assumption: "timing",       flipped_to: "hot",              r: withTiming(readings, "hot")},
  {assumption: "relationship", flipped_to: "owned_and_active", r: withRelationship(readings, "owned_and_active")},
  {assumption: "relationship", flipped_to: "opted_out",        r: withRelationship(readings, "opted_out")}
]

// Evidence-against flips: remove each item once to see if its absence changes the action.
var eaItems = if (readings.evidence_against is Array) readings.evidence_against else []
var eaFlips = eaItems map ((item, idx) -> {
  assumption: "evidence_against",
  flipped_to: "removed: " ++ (item."type" default "unknown"),
  r: withEa(readings, eaItems filter ((e, i) -> i != idx))
})

// Combine, recompute, keep only action-changing flips, strip the internal `r` key.
var all = dimFlips ++ eaFlips
---
(all
  map    ((f) -> {assumption: f.assumption, flipped_to: f.flipped_to, resulting_action: decideAction(f.r)})
  filter ((f) -> f.resulting_action != currentAction))
