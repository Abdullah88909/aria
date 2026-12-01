%dw 2.0
output application/java
// Interleave the batches so the early signal-research budget reaches each stage group.
var batches = payload map ((item) -> item.payload default item)
var failure = (batches filter ((batch) -> batch.ok != true))[0]
var positioned = flatten(batches map ((batch) -> (batch.rows default []) map ((row,i) -> {row:row, position:i})))
---
if (failure != null) failure else {
  ok:true, rows:(positioned orderBy $.position) map $.row,
  resultsReturned:sum(batches map ((batch) -> batch.resultsReturned default 0)), quota:null
}
