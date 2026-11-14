%dw 2.0
// After all searches in a round, add the round to the conversation as a plain Mule list.
// Two new messages: the model's full reply (with its tool_use blocks), then our tool_result blocks.
output application/java
// The conversation so far; if it is somehow not a list, start from an empty list.
var history = if (vars.messages is Array) vars.messages else []
// The model's full original content list (thinking, text, tool_use), cleaned by read-model-reply.dwl.
var assistantBlocks = if (vars.reply.content is Array) vars.reply.content else []
// Our tool_result blocks, one per tool_use block, built by add-tool-result.dwl.
var resultBlocks = if (vars.toolResults is Array) vars.toolResults else []
---
// Old messages, then the assistant turn, then the user turn carrying the tool results.
history ++ [
  // The model's turn, sent back exactly as it came so the tool_use ids stay linked.
  {role: "assistant", content: assistantBlocks},
  // Our turn: the search results, each tagged with the matching tool_use_id.
  {role: "user", content: resultBlocks}
]
