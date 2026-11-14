%dw 2.0
// Build the body for Clay's "run the search" call.
output application/json
---
{
  // First ask for just 1 result (each result uses Clay quota); only on a domain mismatch ask for the next 4 (vars.clayRunLimit).
  limit: vars.clayRunLimit default 1
}
