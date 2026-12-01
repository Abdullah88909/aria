%dw 2.0
output text/plain
var buyer = vars.icp.intent
// Include only constraints supplied by the seller or explicitly selected for this search.
var parts = [buyer.buyer, (buyer.industries default []) joinBy ", ", (vars.clayQuery.used.countries default []) joinBy ", ",
  if (isEmpty(buyer.stages default [])) null else "Latest funding rounds: " ++ (buyer.stages joinBy ", ")]
---
(parts filter ((part) -> not isEmpty(part))) joinBy ". "
