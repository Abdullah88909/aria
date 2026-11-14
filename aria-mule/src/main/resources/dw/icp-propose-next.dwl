%dw 2.0
// What to do after one AI draft (0.7.2): done, retry once, or fail now.
// Fail fast (no retry) when the model wrote no answer because it used the whole token budget thinking:
// no JSON object, stop_reason max_tokens and no text block. A retry would only burn the same budget again.
// A parseable-but-invalid draft (or other parse problems) still gets one retry.
// Output: {action: "done" | "retry" | "fail", code: null | "no_answer_max_tokens" | "invalid_after_retry"}.
output application/java
// Safe facts about the reply (from dw/icp-propose-read.dwl).
var shape = vars.proposeRead.shape default {}
// No usable JSON object.
var noObject = vars.proposeRead.candidate == null
// Cut off at max_tokens without writing any text.
var thinkingOnly = noObject and (shape.stop_reason == "max_tokens") and (shape.source != "text")
---
if (vars.icpCheck.ok default false) {action: "done", code: null}
else if (thinkingOnly) {action: "fail", code: "no_answer_max_tokens"}
else if (((vars.proposeAttempt default 1) as Number) < 2) {action: "retry", code: null}
else {action: "fail", code: "invalid_after_retry"}
