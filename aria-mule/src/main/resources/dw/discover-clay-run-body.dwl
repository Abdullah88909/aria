%dw 2.0
// Body for Clay's "run the search" call (POST /public/v0/search/query-mode/{search_id}/run): {limit}.
output application/json
---
{
  // How many companies (1-25 for discover; Clay allows 1-500).
  limit: (vars.discoverRequest.limit default 10) as Number
}
