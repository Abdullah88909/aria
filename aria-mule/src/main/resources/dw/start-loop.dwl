%dw 2.0
// Set up the agent loop's starting state as plain Mule objects (real lists, not text or streams).
// The flow copies each field into its own variable.
output application/java
---
{
  // The conversation starts with just the caller's question (already checked by validate-ask.dwl).
  messages: [{role: "user", content: vars.validation.question}],
  // No searches have run yet.
  toolsUsed: [],
  // No source web addresses yet.
  sources: [],
  // Token totals start at zero.
  usage: {input_tokens: 0, output_tokens: 0}
}
