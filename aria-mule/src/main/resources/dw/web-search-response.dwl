%dw 2.0
// Shrink Tavily's reply to at most 5 results with only title, url, snippet (and publish date when sent).
output application/java
// Bring in "take", which keeps only the first N items of a list.
import take from dw::core::Arrays
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Longest snippet we pass to the model, to keep token use small.
var maxSnippet = 500
// Turn any value into text; null or unreadable values become "".
fun toText(v) = if (v is String) v else (try(() -> v as String).result default "")
// Cut a text to maxSnippet characters if it is longer.
fun shorten(text: String): String = if (sizeOf(text) > maxSnippet) text[0 to (maxSnippet - 1)] else text
// Read the body: JSON is used directly; text or bytes are parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
// The body, only if it is a JSON object; otherwise an empty object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else {}
// The results list, only if it is a list; keep only real objects inside it.
var results = (if (body.results is Array) body.results else []) filter ((r) -> r is Object)
---
// Take the first 5 results (Tavily already sorts best first) and keep 3 fields from each.
(results take 5) map ((r) -> {
  // Page title, or empty text if missing.
  title: toText(r.title),
  // Page web address, or empty text if missing.
  url: toText(r.url),
  // Short text from the page (Tavily calls it content), cut to maxSnippet characters.
  snippet: shorten(toText(r.content)),
  // Publish date, only when Tavily sends one (news searches).
  (published_date: toText(r.published_date)) if (r.published_date is String)
})
