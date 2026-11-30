%dw 2.0
// AC-166: apply the AI filter result to vars.discoverCandidates.
// Keeps only candidates whose domain appears in vars.discoverFilterResult.filtered.
// If the filter would drop every candidate (AI dropped all), pass the originals through so
// ICP scoring can still rank them — better than returning zero results.
// Input: vars.discoverCandidates (original), vars.discoverFilterResult ({filtered, dropped, fallback})
// Output: updated discoverCandidates object with candidates array filtered.
output application/java

var original  = if (vars.discoverCandidates is Object) vars.discoverCandidates else {candidates: []}
var keepList  = if (vars.discoverFilterResult.filtered is Array) vars.discoverFilterResult.filtered else []
var filtered  = original.candidates filter ((c) -> keepList contains ((c.domain default "") as String))
---
original ++ {
  // Fall back to unfiltered list when the AI drops everything — always return something to score.
  candidates: if (isEmpty(filtered)) original.candidates else filtered
}
