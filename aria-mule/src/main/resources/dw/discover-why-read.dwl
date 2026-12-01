%dw 2.0
// Read the AI's "why it fits" lines (0.7.1: robust JSON extraction, same helpers as icp-propose-read.dwl).
// Only domains that are in vars.discoverRows are kept (the AI cannot add companies); one line per domain, max 200 characters.
// Output: {lines: {domain: line}, status: "ok" | "ai_no_usable_lines", parse_error: code or null}.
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
// Our domains (only these may get a line).
var ours = (vars.discoverRows default []) map ((r) -> lower(((r.domain default "") as String)))
// The model's text (all text blocks joined by read-model-reply.dwl).
var text = (vars.reply.text default "") as String
// The JSON object found in it, or null.
var found = extractObject(text)
// The items list, if the object has one.
var items = (if ((found.obj is Object) and (found.obj.items is Array)) found.obj.items else []) filter ((i) -> (i is Object) and (i.domain is String))
// Items for our domains only, first line per domain.
var good = (items filter ((i) -> ours contains lower(trim(i.domain as String)))) distinctBy ((i) -> lower(trim(i.domain as String)))
// Domain -> line (trimmed, max 200 characters).
// A missing fit summary does not invalidate a separate signal or action explanation.
var withSummary = good filter ((i) -> i.why is String and !isEmpty(trim(i.why)))
var lines = {(withSummary map ((i) -> {(lower(trim(i.domain as String))): do { var w = trim(i.why as String) --- if (sizeOf(w) > 200) w[0 to 199] else w }}))}
---
{
  // The lines.
  lines: lines,
  (observations: {(good map ((i) -> {(lower(trim(i.domain))): i.observations default []}))}) if (not isEmpty(good filter ((i) -> i.observations is Array))),
  (actions: {(good map ((i) -> {(lower(trim(i.domain))): {action:i.action,reason:i.action_reason,trigger:i.trigger}}))}) if (not isEmpty(good filter ((i) -> i.action is String))),
  // ok when at least one line is usable.
  status: if (isEmpty(lines)) "ai_no_usable_lines" else "ok",
  // Safe reason code when nothing parsed.
  parse_error: if (found.obj == null) (found.reason default "invalid_json") else null
}
