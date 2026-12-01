%dw 2.0
// AC-166: apply the AI filter result to vars.discoverCandidates.
// Keeps only candidates whose domain appears in vars.discoverFilterResult.filtered.
// Input: vars.discoverCandidates (original), vars.discoverFilterResult ({filtered, dropped, fallback})
// Output: updated discoverCandidates object with candidates array filtered.
output application/java

var original  = if (vars.discoverCandidates is Object) vars.discoverCandidates else {candidates: []}
var keepList  = if (vars.discoverFilterResult.filtered is Array) vars.discoverFilterResult.filtered else []
var filtered  = original.candidates filter ((c) -> keepList contains ((c.domain default "") as String))
---
(original - "candidates") ++ {
  candidates: filtered
}
