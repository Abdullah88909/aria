%dw 2.0
// What the agent sees from discover_companies: the ranked companies (no why lines), or the error (0.7.1: body read safely).
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The outcome of aria-discover-run.
var r = vars.discoverOutcome default {}
// The reply body as an object, or {}.
var b = do { var x = if (r.body is String) (try(() -> read(r.body as String, "application/json")).result default {}) else {} --- if (x is Object) x else {} }
// The results list, or [].
var res = (if (b.results is Array) b.results else []) filter ((x) -> (x is Object) and (x.domain is String))
---
if (r.ok default false) {
  // Companies without why_fits (the agent writes its own answer).
  companies: res map ((x) -> x - "why_fits"),
  // Counts, mapping, budget.
  meta: if (b.meta is Object) b.meta else {},
  // The rule for the agent.
  data_note: "Companies come only from the search provider named in meta.provider. Use the saved score and action. The score sums approved points from the recorded evidence. Do not add companies that are not in this list.",
  // Company sites as sources.
  sources: res map ((x) -> "https://" ++ (x.domain as String))
} else {
  // No companies.
  companies: [],
  // ARIA's error code.
  error: (r.error default "INTERNAL_ERROR") as String,
  // Plain message.
  message: (r.message default "Discovery failed.") as String,
  // No sources.
  sources: []
}
