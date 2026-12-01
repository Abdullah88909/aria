%dw 2.0
// Read the AI's ICP draft out of vars.reply (0.7.1: robust).
// Accepts ```json or plain ``` fences, prose before/after, a JSON object sent as a JSON string (even twice encoded) and several text blocks.
// If the text blocks are empty, the thinking blocks are searched as a last resort (the validator still checks everything).
// Output: {candidate (the object with version "<today>.draft") or null, parseError (short message) or null, shape (safe facts for the log, never model text), logLine}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// ---- JSON extract helpers: same text in icp-propose-read.dwl and discover-why-read.dwl (a test keeps them identical) ----
// Scan text for the first balanced {...} block starting at or after "from"; braces inside "strings" do not count.
// Returns {start, end} (end = -1 when the braces never close, start = -1 when there is no "{").
fun balancedBlock(text: String, from: Number) = do {
  // The characters after "from".
  var chars = if (from >= sizeOf(text)) [] else (text[from to -1] splitBy "")
  // Walk them once, tracking depth, inside-a-string and escape state; stop changing once the block closes.
  var st = chars reduce ((ch, acc = {i: from, depth: 0, inStr: false, esc: false, start: -1, end: -1}) ->
    // Already closed: keep the answer.
    if (acc.end >= 0) acc
    // Not started yet: start at the first "{".
    else if (acc.start < 0) (if (ch == "{") {i: acc.i + 1, depth: 1, inStr: false, esc: false, start: acc.i, end: -1} else {i: acc.i + 1, depth: 0, inStr: false, esc: false, start: -1, end: -1})
    // Inside a string, after a backslash: this character is escaped.
    else if (acc.inStr and acc.esc) {i: acc.i + 1, depth: acc.depth, inStr: true, esc: false, start: acc.start, end: -1}
    // Inside a string: a backslash escapes the next character; a quote ends the string.
    else if (acc.inStr) {i: acc.i + 1, depth: acc.depth, inStr: not (ch == "\""), esc: ch == "\\", start: acc.start, end: -1}
    // A quote starts a string.
    else if (ch == "\"") {i: acc.i + 1, depth: acc.depth, inStr: true, esc: false, start: acc.start, end: -1}
    // An opening brace goes one level deeper.
    else if (ch == "{") {i: acc.i + 1, depth: acc.depth + 1, inStr: false, esc: false, start: acc.start, end: -1}
    // A closing brace at depth 1 closes the block here.
    else if ((ch == "}") and (acc.depth == 1)) {i: acc.i + 1, depth: 0, inStr: false, esc: false, start: acc.start, end: acc.i}
    // A closing brace deeper down goes one level up.
    else if (ch == "}") {i: acc.i + 1, depth: acc.depth - 1, inStr: false, esc: false, start: acc.start, end: -1}
    // Any other character.
    else {i: acc.i + 1, depth: acc.depth, inStr: acc.inStr, esc: false, start: acc.start, end: -1})
  ---
  // Where the block starts and ends (or -1s); an empty text gives no block.
  {start: (st.start default -1) as Number, end: (st.end default -1) as Number}
}

// Parse JSON text safely: {ok, value}; never throws.
fun parseJson(t: String) = do {
  // Try to read it.
  var r = try(() -> read(t, "application/json"))
  ---
  // Success flag and value.
  {ok: r.success, value: if (r.success) r.result else null}
}

// The text inside the first ``` fence (```json or plain ```), or the whole text when there is no complete fence.
fun unfence(t: String) = do {
  // Groups: [whole, inside] for the first fenced part.
  var m = t match /(?s)^.*?```[A-Za-z0-9_-]*[ \t]*\r?\n?(.*?)```.*$/
  ---
  // Inside the fence if found, else the text as it was.
  if (isEmpty(m)) t else (m[1] default t)
}

// Up to 3 tries at the first balanced blocks in the text: the first block that parses as a JSON object wins.
fun objectFromText(t: String, from: Number, triesLeft: Number) = do {
  // The next balanced block.
  var b = balancedBlock(t, from)
  // Its text, if it closed.
  var blockText = if ((b.start >= 0) and (b.end > b.start)) t[b.start to b.end] else null
  // Parsed, if there was a block.
  var parsed = if (blockText == null) {ok: false, value: null} else parseJson(blockText)
  ---
  // No "{" at all.
  if (b.start < 0) {obj: null, reason: "no_object_found"}
  // A "{" that never closes (often a reply cut off by max_tokens).
  else if (b.end < 0) {obj: null, reason: "unbalanced_braces"}
  // Parsed into an object: done.
  else if (parsed.ok and (parsed.value is Object)) {obj: parsed.value, reason: null}
  // Did not parse: try the next block, if tries are left (if there is no next block, the answer is still "invalid_json").
  else if (triesLeft > 1) do { var next = objectFromText(t, b.end + 1, triesLeft - 1) --- if (next.reason == "no_object_found") {obj: null, reason: "invalid_json"} else next }
  // Out of tries.
  else {obj: null, reason: "invalid_json"}
}

// The full extraction: unwrap JSON-string wrapping (up to 2 times), remove fences, then find the object.
// Returns {obj, reason, fenced, wrapped}.
fun extractObject(raw: String) = do {
  // Text without surrounding spaces.
  var t0 = trim(raw)
  // Whole text is a JSON string (starts and ends with a quote): read it once.
  var w1 = if ((t0 startsWith "\"") and (t0 endsWith "\"")) parseJson(t0) else {ok: false, value: null}
  // The text after one unwrap.
  var t1 = if (w1.ok and (w1.value is String)) trim(w1.value as String) else t0
  // Twice encoded: unwrap again.
  var w2 = if ((t1 startsWith "\"") and (t1 endsWith "\"")) parseJson(t1) else {ok: false, value: null}
  // The text after both unwraps.
  var t2 = if (w2.ok and (w2.value is String)) trim(w2.value as String) else t1
  // Were there fences?
  var fenced = t2 contains "```"
  // The fenced part first; if that has no object, the whole text.
  var inFence = if (fenced) objectFromText(unfence(t2), 0, 3) else {obj: null, reason: "no_fence"}
  // The result.
  var found = if (inFence.obj != null) inFence else objectFromText(t2, 0, 3)
  ---
  // Object (or null), reason code (or null), and what wrapping was seen.
  {obj: found.obj, reason: if (isEmpty(t2)) "empty_text" else found.reason, fenced: fenced, wrapped: (w1.ok and (w1.value is String))}
}

// A safe one-word class for the first character (for logs): none, brace, bracket, quote, backtick, letter, digit, other.
fun firstCharClass(t: String) = do {
  // The first non-space character, or "".
  var c = if (isEmpty(trim(t))) "" else trim(t)[0]
  ---
  // Its class.
  if (c == "") "none" else if (c == "{") "brace" else if (c == "[") "bracket" else if (c == "\"") "quote" else if (c == "`") "backtick" else if (c matches /[A-Za-z]/) "letter" else if (c matches /[0-9]/) "digit" else "other"
}
// ---- end of JSON extract helpers ----
// The reply's content blocks (real objects only).
var blocks = (if (vars.reply.content is Array) vars.reply.content else []) filter ((b) -> b is Object)
// Text of one block's field: text stays text, an object or list is written as JSON, anything else is "".
fun blockText(v) = if (v is String) v as String else if ((v is Object) or (v is Array)) write(v, "application/json", {indent: false}) else ""
// All "text" blocks joined (several blocks are fine); falls back to vars.reply.text.
var fromText = do { var j = (blocks filter ((b) -> b."type" == "text")) map ((b) -> blockText(b.text)) joinBy "" --- if (isEmpty(trim(j))) ((vars.reply.text default "") as String) else j }
// The thinking blocks joined, used only when there is no text at all.
var fromThinking = (blocks filter ((b) -> b."type" == "thinking")) map ((b) -> blockText(b.thinking)) joinBy "\n"
// Where we read from.
var source = if (not isEmpty(trim(fromText))) "text" else if (not isEmpty(trim(fromThinking))) "thinking" else "none"
// The text we search.
var raw = if (source == "text") fromText else if (source == "thinking") fromThinking else ""
// The extraction result.
var found = extractObject(raw)
// Today's date for the draft version.
var today = now() as Date as String {format: "yyyy-MM-dd"}
// Short, safe reason when nothing usable was found.
var reason = if (found.obj != null) null else if (source == "none") "empty_reply" else (found.reason default "invalid_json")
// The block types seen, for the log (for example "thinking|text").
var types = ((blocks map ((b) -> if (b."type" is String) b."type" as String else "unknown")) distinctBy ((x) -> x)) joinBy "|"
// Safe facts about the raw reply (no model text).
var shape = {
  source: source,
  length: sizeOf(raw),
  first_char: firstCharClass(raw),
  fences: found.fenced default false,
  json_string_wrapped: found.wrapped default false,
  block_types: if (isEmpty(types)) "none" else types,
  stop_reason: (vars.reply.stopReason default "none") as String,
  parse_error: reason default "none"
}
---
{
  // The draft, or null.
  candidate: if (found.obj != null) (found.obj - "version") ++ {version: today ++ ".draft"} else null,
  // A short message for the retry turn, or null.
  parseError: if (reason == null) null else "The reply was not one JSON object (" ++ reason ++ (if (shape.stop_reason == "max_tokens") ", the answer was cut off at max_tokens" else "") ++ "). Return only the JSON object.",
  // Safe facts for the log.
  shape: shape,
  // One safe log line (types, sizes and codes only).
  logLine: "source=" ++ shape.source ++ ", length=" ++ (shape.length as String) ++ ", first_char=" ++ shape.first_char ++ ", fences=" ++ (shape.fences as String) ++ ", json_string_wrapped=" ++ (shape.json_string_wrapped as String) ++ ", block_types=" ++ shape.block_types ++ ", stop_reason=" ++ shape.stop_reason ++ ", parse_error=" ++ shape.parse_error
}
