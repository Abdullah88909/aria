%dw 2.0
// Collect the parallel-foreach results into one ranked list and apply filters.tiers (after scoring).
// Input: payload = the list parallel-foreach returns (each item has .payload = one row from discover-row.dwl).
// Output: {rows (ranked), filtered_by_tier}.
output application/java
// A number for sorting: numbers stay, anything else becomes the fallback (0.7.1: never fails on odd values).
fun sortNum(v, d) = if (v is Number) v else d
// The rows (skip anything that is not a row).
var rows = ((if (payload is Array) payload else []) map ((m) -> if ((m is Object) and (m.payload is Object)) m.payload else m)) filter ((r) -> (r is Object) and (r.domain is String))
// Tiers to keep, or null for all.
var tiers = if (vars.discoverRequest.filters.tiers is Array) vars.discoverRequest.filters.tiers else null
// Rows in allowed tiers.
var qualified = rows filter ((r) -> r.qualification.status == "match")
var kept = if (tiers is Array) (qualified filter ((r) -> tiers contains (r.tier default ""))) else qualified
var ranked = kept orderBy ((r) -> r.domain as String) orderBy ((r) -> -(sortNum(r.signal_strength, 0))) orderBy ((r) -> -(sortNum(r.score, -1)))
---
{
  // Highest score first, then strongest signals, then domain A-Z (so the order is stable).
  eligible: ranked,
  rows: ranked filter ((r,i) -> i < (vars.discoverRequest.limit default 25)),
  research: (rows filter ((r) -> not (["match","outside"] contains r.qualification.status))) map ((r) -> {domain: r.domain, reason: r.qualification.reason default "Qualification incomplete"}),
  rejected: (rows filter ((r) -> r.qualification.status == "outside")) map ((r) -> {domain:r.domain,reason:r.qualification.reason}),
  outside: sizeOf(rows filter ((r) -> r.qualification.status == "outside")),
  // Retry missing enrichment on a new search, including optional company lookups.
  enrichment_unavailable: !isEmpty(rows filter ((r) -> r.enrichment_unavailable default false)),
  provider_failures: sizeOf(rows filter ((r) -> r.verification_failed default false)),
  evaluated: sizeOf(rows),
  // How many were dropped by the tier filter.
  filtered_by_tier: sizeOf(qualified) - sizeOf(kept)
}
