%dw 2.0
// Turn the cleaned final reply (vars.reply) into ARIA's small answer.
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
  correlation_id: correlationId
}
