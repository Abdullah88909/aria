%dw 2.0
// The reply for POST /api/v1/icp/propose: the checked draft (NOT saved), how many tries it took, and how to save it.
output application/json
// The clean, valid ICP from icp-validate.dwl (it keeps reason and pain_points).
var icp = vars.icpCheck.icp
---
{
  // The draft ICP in icp.json format, with a reason per criterion and pain points.
  draft: icp,
  // The level used (broad, balanced or strict).
  level: vars.proposeRequest.level,
  // Draft only: nothing was saved.
  saved: false,
  // How to save it: PUT the draft to a profile name of your choice.
  save_with: "PUT /api/v1/icp/profiles/{name} with body {\"icp\": <draft>}",
  // 1 = first draft was valid, 2 = valid after one fix.
  attempts: vars.proposeAttempt,
  // 0.7.3: true when the AI's weights (80-120) were rescaled to add up to exactly 100.
  weights_normalized: vars.proposeNorm.normalized default false,
  // The AI's original weight total, shown only when the weights were rescaled.
  (original_weight_sum: vars.proposeNorm.originalSum) if (vars.proposeNorm.normalized default false),
  // Model name the gateway reported.
  model: vars.reply.model default null,
  // Token totals for all calls.
  usage: vars.usage,
  // Trace ID.
  correlation_id: correlationId
}
