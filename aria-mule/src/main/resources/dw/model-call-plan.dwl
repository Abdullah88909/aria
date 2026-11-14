%dw 2.0
// Plan one model call: how long to wait, whether it must be the final (answer-only) call, and which tools are offered.
// Time budget (CloudHub 2.0 shared space gives a request about 300 seconds):
//   tool-using model calls must finish within 170 s of the start; one tool round can add up to about 90 s;
//   the final answer call then gets what is left up to 285 s (at least 20 s). Worst case stays under 300 s.
output application/java
// Milliseconds since the question arrived (vars.askStartMs is set at the top of aria-ask).
var elapsed = (now() as Number {unit: "milliseconds"}) - (vars.askStartMs default (now() as Number {unit: "milliseconds"}))
// Longest single model wait, in milliseconds (90 seconds).
var maxCallMs = 90000
// Time left for calls that may still ask for tools (170 seconds from the start).
var toolBudgetLeft = 170000 - elapsed
// Time left before our hard stop (285 seconds from the start).
var hardLeft = 285000 - elapsed
// Final call if we used up the tool rounds, or if there is too little time for another tool round.
var forceFinal = (vars.round > vars.maxToolRounds) or (toolBudgetLeft < 20000)
---
{
  // true: tool_choice "none", the model must answer in words now.
  forceFinal: forceFinal,
  // How long to wait for this call: up to 90 s, never past the budget, never under 20 s.
  timeoutMs: if (forceFinal) max([20000, min([maxCallMs, hardLeft])]) else max([20000, min([maxCallMs, toolBudgetLeft])]),
  // Milliseconds used so far, for the log.
  elapsedMs: elapsed,
  // Tool names offered to the model (names only, for the log); must match ask-model-request.dwl.
  toolsOffered: ["web_search"] ++ (if (vars.clayEnabled default false) ["company_research", "icp_score", "buying_signals", "discover_companies"] else [])
}
