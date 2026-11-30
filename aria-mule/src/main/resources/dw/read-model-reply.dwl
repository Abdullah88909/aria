%dw 2.0
// Read the gateway's reply ONCE into a plain, fully-loaded Mule object (vars.reply).
// Every later step reads vars.reply, so nothing depends on the HTTP stream or on odd shapes.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Turn any value into a whole number; anything unreadable (null, text, objects) becomes 0.
fun toNumber(v) = if (v is Number) v else (try(() -> v as Number).result default 0)
// Read a tool's input: an object stays as is, JSON text is parsed, anything else becomes {}.
fun toInput(v) = if (v is Object) v
  // Some providers send the input as JSON text; try to parse it.
  else if (v is String) (do { var p = try(() -> read(v, "application/json")) --- if (p.success and (p.result is Object)) p.result else {} })
  // Missing or strange input becomes an empty object (it will fail the query check).
  else {}
// Read the body: JSON is used directly; text or bytes are parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
// The body, only if it is a JSON object like {...}; otherwise an empty object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else {}
// The content blocks, only if content is a list; keep only real objects inside it.
var blocks = (if (body.content is Array) body.content else []) filter ((b) -> b is Object)
---
{
  // Model name the gateway reports, or null.
  model: if (body.model is String) body.model else null,
  // Why the model stopped ("end_turn", "tool_use", "max_tokens", ...), or null.
  stopReason: if (body.stop_reason is String) body.stop_reason else null,
  // The full original content list, for sending back to the model; tool inputs are made into objects.
  content: blocks map ((b) -> if (b."type" == "tool_use") (b - "input") ++ {"input": toInput(b."input")} else b),
  // All text blocks joined into one string (thinking and tool blocks are skipped; text must be a string).
  text: ((blocks filter ((b) -> b."type" == "text" and (b.text is String))) map ((b) -> b.text)) joinBy "",
  // Just the tool calls: id, name, and input (made into an object).
  toolCalls: (blocks filter ((b) -> b."type" == "tool_use")) map ((b) -> {id: b.id, name: b.name, "input": toInput(b."input")}),
  // Names of the tools the model chose, joined like "company_research|web_search", or "none" (for the log; names only).
  toolNames: do { var names = (blocks filter ((b) -> b."type" == "tool_use")) map ((b) -> if (b.name is String) b.name as String else "unknown") --- if (isEmpty(names)) "none" else names joinBy "|" },
  // Token counts for this call; missing or null values count as 0.
  usage: {
    // Tokens the model read.
    input_tokens: toNumber(body.usage.input_tokens),
    // Tokens the model wrote.
    output_tokens: toNumber(body.usage.output_tokens)
  },
  // The short error type on failure replies (for example "rate_limit_error"), or null.
  errorType: if (body.error."type" is String) body.error."type" else null,
  // The error message (safe to log — no key or user data, just a structural description), or null.
  errorMessage: if (body.error.message is String) body.error.message else null
}
