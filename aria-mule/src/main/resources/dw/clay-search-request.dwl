%dw 2.0
// Build the body for Clay's "create a search" call from one checked company_research call.
output application/json
---
{
  // A Clay search query for the one company with this exact web domain.
  // The domain was already checked (letters, digits, dots, hyphens only), so it cannot break out of the quotes.
  query: "select from companies where domain = \"" ++ ((vars.lookupDomain default vars.toolCall.query) as String) ++ "\""
}
