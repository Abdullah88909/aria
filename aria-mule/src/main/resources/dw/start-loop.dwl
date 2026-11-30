%dw 2.0
// Set up the agent loop's starting state as plain Mule objects (real lists, not text or streams).
// The flow copies each field into its own variable.
output application/java
---
{
  // The conversation starts with just the caller's question (already checked by validate-ask.dwl).
  // Use the array content format so all messages in the conversation are consistent; Anthropic's
  // validator can reject round-2 requests when the first message uses the shorthand string form.
  messages: [{role: "user", content: [{"type": "text", text: vars.validation.question}]}],
  // No searches have run yet.
  toolsUsed: [],
  // No source web addresses yet.
  sources: [],
  // Token totals start at zero.
  usage: {input_tokens: 0, output_tokens: 0}
}
