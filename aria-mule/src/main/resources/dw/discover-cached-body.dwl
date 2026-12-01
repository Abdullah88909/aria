%dw 2.0
// A cache hit (vars.discoverCached, JSON text) as a success outcome {ok, status, body}: same results, meta marked cached (0.7.1: one meta key, guarded).
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The cached reply, or {} if unreadable.
var c = do { var r = try(() -> read(vars.discoverCached as String, "application/json")).result default {} --- if (r is Object) r else {} }
// The old meta without the fields we replace.
var oldMeta = (if (c.meta is Object) c.meta else {}) - "cached" - "clay_results_used" - "correlation_id"
---
if (not ((c.results is Array) and (c.meta is Object))) {ok:false,status:502,error:"INVALID_CACHED_DISCOVERY",message:"Saved search results are unreadable. Run the search again."} else {
  // Success.
  ok: true,
  // HTTP 200.
  status: 200,
  // The reply as JSON text: results unchanged, meta says cached, no Clay results used, this request's id.
  body: write({results: if (c.results is Array) c.results else [], meta: oldMeta ++ {cached: true, clay_results_used: 0, correlation_id: correlationId}}, "application/json", {indent: false})
}
