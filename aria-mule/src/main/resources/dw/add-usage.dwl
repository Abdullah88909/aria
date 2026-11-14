%dw 2.0
// Add this model call's token counts (from vars.reply) to the running total for the whole request.
output application/java
---
{
  // Tokens the model read so far, plus the tokens it read this time (missing counts as 0).
  input_tokens: (vars.usage.input_tokens default 0) + (vars.reply.usage.input_tokens default 0),
  // Tokens the model wrote so far, plus the tokens it wrote this time (missing counts as 0).
  output_tokens: (vars.usage.output_tokens default 0) + (vars.reply.usage.output_tokens default 0)
}
