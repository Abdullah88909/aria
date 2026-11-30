%dw 2.0
// 0.8.0 Engage: the numbered evidence the AI is allowed to use. Built by Mule, never by the AI.
// S = a detected buying signal (dated, with a source URL), F = a fact used in the fit score, P = a buyer pain point from the ICP.
// Input: vars.brief (account-brief.dwl) and vars.icp (the resolved ICP).
output application/java
// Bring in take (the first n items, safe when the list is shorter).
import take from dw::core::Arrays
// The brief.
var b = vars.brief default {}
// Detected signals with real evidence text. 0.8.1: tech_gaps is left out: "a page mentions SAP" is too weak to put in front of a prospect.
var sigs = (b.signals default []) filter ((s) -> (s.signal != "tech_gaps") and (s.status == "detected") and (s.evidence is String) and (not isEmpty(trim(s.evidence as String))))
// Fit facts: criteria that earned points and have a readable value.
var facts = (b.fit.breakdown default []) filter ((r) -> ((r.points default 0) > 0) and (r.value != null))
// The ICP's buyer pain points (up to 6).
var pains = take((vars.icp.pain_points default []) filter ((pt) -> pt is String), 6)
---
// One flat list: {id, kind, text, source_url?, as_of?}.
(sigs map ((s, i) -> {
  // S1, S2, ...
  id: "S" ++ ((i + 1) as String),
  // A buying signal.
  kind: "signal",
  // Signal name + the evidence text.
  text: (s.signal as String) ++ ": " ++ (s.evidence as String),
  // Where it came from.
  source_url: s.source_url default null,
  // When.
  as_of: s.as_of default null
}))
++ (facts map ((r, i) -> {
  // F1, F2, ...
  id: "F" ++ ((i + 1) as String),
  // A company fact from the company-data provider.
  kind: "fact",
  // Criterion label + value, e.g. "Employees: 5,001-10,000".
  text: ((r.label default r.criterion) as String) ++ ": " ++ (write(r.value, "text/plain") default "")
}))
++ (pains map ((p, i) -> {
  // P1, P2, ...
  id: "P" ++ ((i + 1) as String),
  // A pain point the seller's ICP says buyers like this have (a hypothesis, not a fact about this company).
  kind: "pain_point",
  // The pain point text.
  text: p as String
}))
