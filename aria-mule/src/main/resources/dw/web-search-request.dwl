%dw 2.0
// Build the argument map for Tavily's MCP tool call from one checked tool call.
output application/java
---
{
  // The search words: a buying-signal query (vars.searchSpec) or the checked tool call.
  query: vars.searchSpec.query default vars.toolCall.query,
  // Optional: "news" for news articles (buying signals only).
  (topic: vars.searchSpec.topic) if (vars.searchSpec.topic is String),
  // Optional: only results published on or after this date, YYYY-MM-DD (buying signals only).
  (start_date: vars.searchSpec.start_date) if (vars.searchSpec.start_date is String),
  // Ask for each result's publish date when a signal needs dates.
  (include_published_date: true) if (vars.searchSpec.start_date is String),
  // "basic" costs 1 Tavily credit and is fast enough.
  search_depth: "basic",
  // Never ask for more than 5 results.
  max_results: 5,
  // We do not want Tavily's own AI summary.
  include_answer: false,
  // We do not want whole web pages, only short snippets.
  include_raw_content: false,
  // We do not want images.
  include_images: false
}
