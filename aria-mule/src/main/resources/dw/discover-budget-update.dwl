%dw 2.0
// New saved budget state after a provider call: add the results Clay returned, and keep Clay's own quota numbers.
// Output: {window_start, used, clay}; the flow writes it as one line of JSON text into the ARIA_Clay_Budget store.
output application/java
// Now in seconds.
var nowSec = vars.budgetNowSec default (now() as Number {unit: "seconds"})
// The state read before the call.
var b = vars.budgetCheck
// Clay's quota numbers from this reply, or null.
var q = vars.providerResult.quota
---
{
  // Same 30-day window.
  window_start: b.window_start,
  // Results used so far plus this call's results.
  used: (b.used default 0) + ((vars.providerResult.resultsReturned default 0) as Number),
  // Clay's numbers from this reply (or the older snapshot if none came back).
  clay: if (q != null) {limit: q.limit, used: q.used, remaining: q.remaining, resets_at: q.resets_at, seen_at: nowSec} else b.clay
}
