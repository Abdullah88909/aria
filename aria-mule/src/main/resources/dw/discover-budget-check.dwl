%dw 2.0
// Clay budget guard for discover, BEFORE any Clay call.
// Inputs: vars.budgetText (saved JSON text or ""), vars.discoverConfig {periodBudget, reserve}, vars.discoverRequest.limit, vars.budgetNowSec (tests only).
// Output: {ok, used, period_budget, clay_remaining, allowed, window_start, message?}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Now in seconds.
var nowSec = vars.budgetNowSec default (now() as Number {unit: "seconds"})
// 30 days in seconds (Clay's free and paid periods are rolling 30 days).
var periodSec = 30 * 86400
// The saved state, or null.
var saved = if (isEmpty((vars.budgetText default "") as String)) null else (try(() -> read(vars.budgetText as String, "application/json")).result default null)
// A saved state that is still inside its 30-day window, else a fresh one.
var state = if ((saved is Object) and (saved.window_start is Number) and ((nowSec - saved.window_start) < periodSec)) saved else {window_start: nowSec, used: 0, clay: if (saved is Object) saved.clay else null}
// Our own period budget (property clay.discover.periodBudget, default 10000).
var budget = (vars.discoverConfig.periodBudget default 10000) as Number
// Results kept back for single-company lookups (property clay.discover.reserve, default 100).
var reserve = (vars.discoverConfig.reserve default 100) as Number
// Clay's own "remaining" from its last reply, if seen in the last 30 days.
var clayRemaining = if ((state.clay.remaining is Number) and (state.clay.seen_at is Number) and ((nowSec - state.clay.seen_at) < periodSec)) state.clay.remaining else null
// What is left: the smaller of our own count and Clay's count.
var left = (min([budget - ((state.used default 0) as Number)] ++ (if (clayRemaining != null) [clayRemaining] else [])) default 0) as Number
// What this call may use after the reserve.
var allowed = (max([0, left - reserve]) default 0) as Number
// What this call wants.
var wanted = min([100, (vars.discoverRequest.limit as Number) * 2])
---
{
  // OK only if the whole limit fits.
  ok: wanted <= allowed,
  // Results used by discover in this window.
  used: (state.used default 0) as Number,
  // Our budget.
  period_budget: budget,
  // Clay's own remaining count, or null.
  clay_remaining: clayRemaining,
  // How many results this call could use.
  allowed: allowed,
  // Start of the current 30-day window (seconds).
  window_start: state.window_start,
  // Last Clay quota snapshot (kept as is).
  clay: state.clay default null,
  // Plain message when refused.
  (message: "Clay results budget nearly used up: " ++ (allowed as String) ++ " results may be used now (" ++ (reserve as String) ++ " are kept for single-company lookups). Ask for a smaller limit or wait for the 30-day window to roll." ++ (if (state.clay.resets_at is String) " Clay says its quota resets at " ++ (state.clay.resets_at as String) ++ "." else "")) if (wanted > allowed)
}
