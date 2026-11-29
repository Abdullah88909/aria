%dw 2.0
// AC-158: Map Exa's /search response to ARIA's internal {title, url, snippet, published_date?} shape.
// Downstream callers (signals-detect.dwl, verifier) read snippet and published_date — field names unchanged.
output application/java
import take from dw::core::Arrays
import try from dw::Runtime
// Longest snippet passed to the model.
var maxSnippet = 500
fun toText(v) = if (v is String) v else (try(() -> v as String).result default "")
fun shorten(text: String): String = if (sizeOf(text) > maxSnippet) text[0 to (maxSnippet - 1)] else text
// Parse body: JSON used directly; text/bytes parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
var body = if (parsed.success and (parsed.result is Object)) parsed.result else {}
var results = (if (body.results is Array) body.results else []) filter ((r) -> r is Object)
---
// Take first 5 (Exa sorts by relevance) and map to the internal shape.
(results take 5) map ((r) -> {
  title: toText(r.title),
  url:   toText(r.url),
  // Exa returns highlights as an array of strings; take the first one as the snippet.
  snippet: shorten(toText(if (r.highlights is Array and not isEmpty(r.highlights)) r.highlights[0] else null)),
  // publishedDate (camelCase from Exa) exposed as published_date to match downstream expectations.
  (published_date: toText(r.publishedDate)) if (r.publishedDate is String)
})
