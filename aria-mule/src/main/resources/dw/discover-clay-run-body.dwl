%dw 2.0
// Body for Clay's "run the search" call (POST /public/v0/search/query-mode/{search_id}/run): {limit}.
output application/json
---
{
  // Over-fetch 2x so the AI pre-filter has enough candidates after dropping non-fits.
  // discover-candidates.dwl caps the final list at the user's requested limit.
  limit: do { var n = ((vars.discoverRequest.limit default 10) as Number) * 2 --- if (n > 100) 100 else n as Number }
}
