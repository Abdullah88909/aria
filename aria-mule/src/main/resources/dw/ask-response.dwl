%dw 2.0
// Turn the cleaned final reply (vars.reply) into ARIA's small answer.
// AC-096: pipeline object added additively; all pre-Phase-6 keys are unchanged.
output application/json
---
{
  // The text blocks joined into one answer (read-model-reply.dwl already skipped thinking and tool blocks).
  answer: vars.reply.text default "",
  // The model the gateway says it actually used.
  model: vars.reply.model default null,
  // Token counts added up over every model call in this request.
  usage: vars.usage,
  // Each search Mule ran for the model: tool name and the query it used.
  tools_used: vars.toolsUsed default [],
  // Every web address the searches returned, without repeats.
  sources: vars.sources default [],
  // Trace ID so this answer can be matched to log lines in Runtime Manager.
  correlation_id: correlationId,
  // AC-096: pipeline step metadata and structured outputs.
  // Populated by ask.xml after the agentic loop; null fields indicate the step was not instrumented.
  pipeline: {
    research: {
      latency_ms: vars.pipelineResearchLatencyMs default null,
      provider:   vars.pipelineResearchProvider  default "vercel_gateway",
      model_used: vars.pipelineResearchModel     default null
    },
    analysis: {
      // When AI path ran, use the AI latency and provider; otherwise the DW rules values.
      latency_ms:        (vars.pipelineAiLatencyMs  default vars.pipelineAnalysisLatencyMs) default null,
      provider:          (vars.pipelineAnalysis.provider default "dataweave") as String,
      model_used:        vars.pipelineAnalysis.model_used default null,
      // Structured decision: readings, action, reason, what_would_change (null if analysis did not run).
      readings:          if (vars.pipelineAnalysis is Object) vars.pipelineAnalysis.readings          else null,
      action:            if (vars.pipelineAnalysis is Object) vars.pipelineAnalysis.action            else null,
      reason:            if (vars.pipelineAnalysis is Object) vars.pipelineAnalysis.reason            else null,
      what_would_change: if (vars.pipelineAnalysis is Object) vars.pipelineAnalysis.what_would_change else null,
      // AC-106: most likely buyer role inferred from matched trigger hypothesis (null when unknown).
      buyer_role:        vars.pipelineBuyerRole.buyer_role        default null,
      trigger_hypothesis: vars.pipelineBuyerRole.trigger_hypothesis default null,
      // AC-107: one-line rep-facing next step derived from action.
      next_step:         vars.pipelineNextStep.next_step          default null
    },
    verification: {
      latency_ms:    vars.pipelineVerifLatencyMs default null,
      provider:      "dataweave",
      model_used:    null,
      claim_verdicts: if (vars.pipelineVerification is Object) vars.pipelineVerification.claim_verdicts else null
    },
    draft: {
      latency_ms: vars.pipelineDraftLatencyMs default null,
      provider:   "dataweave",
      model_used: null,
      claim_map:  if (vars.pipelineDraft is Object) vars.pipelineDraft.claim_map else null
    }
  }
}
