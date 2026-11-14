%dw 2.0
// Body for Clay's "create a search" call (POST /public/v0/search/query-mode): {query}.
output application/json
---
{
  // The Clay search query built by dw/discover-clay-query.dwl.
  query: (vars.clayQuery.query default "select from companies where estimated_employee_count >= 1") as String
}
