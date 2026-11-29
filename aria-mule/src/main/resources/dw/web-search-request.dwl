%dw 2.0
// AC-157: Build the JSON body for Exa's direct REST API POST /search.
output application/json
---
{
  // The search query: from a buying-signal spec or a checked tool call.
  query: vars.searchSpec.query default vars.toolCall.query,
  // Always ask for 5 results.
  numResults: 5,
  // Neural search gives the best semantic relevance for buying-signal queries ("type" quoted — DW reserved word).
  "type": "neural",
  // Let Exa rephrase the query for better recall.
  useAutoprompt: true,
  // Request short highlight snippets — 2 sentences per result, 1 highlight per URL.
  contents: {
    highlights: {
      numSentences: 2,
      highlightsPerUrl: 1
    }
  },
  // Optional: only results published on or after this date (buying signals only), ISO-8601.
  (startPublishedDate: vars.searchSpec.start_date) if (vars.searchSpec.start_date is String)
}
