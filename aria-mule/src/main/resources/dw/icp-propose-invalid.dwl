%dw 2.0
// The 422 reply when the AI's draft is unusable: after one retry, or at once when the model wrote no answer (0.7.2).
// reasons: the parse problem when no JSON object was found, else the validator's errors.
// reply_shape: safe facts about the last reply (types, sizes, codes; never model text), to help find the cause.
output application/json
---
{
  // ARIA's error code.
  error: "ICP_DRAFT_INVALID",
  // Plain message.
  message: if (vars.proposeNext.code == "no_answer_max_tokens") "The AI used its whole token budget thinking and wrote no ICP. Try again; if it keeps happening, change the propose model settings." else "The AI could not produce a valid ICP after one retry. Try again or use a clearer business description.",
  // Why it failed.
  reasons: if (vars.proposeNext.code == "no_answer_max_tokens") ["The model spent its whole token budget thinking and wrote no answer (stop_reason max_tokens, no text block). Not retried. Check ai.propose.model, ai.propose.reasoning and ai.propose.maxTokens."]
    else if (vars.proposeRead.candidate == null) [vars.proposeRead.parseError default "The reply was not one JSON object."]
    else (vars.icpCheck.errors default ["unknown problem"]),
  // Why it stopped: no_answer_max_tokens (failed fast) or invalid_after_retry.
  code: vars.proposeNext.code default "invalid_after_retry",
  // Whether the one retry was used.
  retried: ((vars.proposeAttempt default 1) as Number) > 1,
  // Safe facts about the last reply.
  reply_shape: vars.proposeRead.shape default null,
  // How many AI calls were made.
  attempts: vars.proposeAttempt default null,
  // The request id for the logs.
  correlation_id: correlationId
}
