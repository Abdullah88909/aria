%dw 2.0
// AC-062/063: build the Salesforce payload for POST /api/v1/account/create.
// Idempotent upsert: if an Account with this exact website already exists, update it (no field overwrites);
// otherwise create one with Name, Website, Rating=Cold and a discover description.
// Input: vars.accountCreateRequest {domain, company, score, tier}, vars.accountMatches (SF LIKE query rows).
output application/java
// Tidy a website to a bare domain for exact matching (same logic as crm-records.dwl).
fun tidy(s) = ((lower(trim((s default "") as String)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// The validated request fields.
var req = vars.accountCreateRequest
var d   = req.domain
// All query rows whose tidied Website is an exact match.
var exact = (vars.accountMatches default []) filter ((a) -> tidy(a.Website) == d)
// First exact match (most recently modified because the query orders by LastModifiedDate DESC).
var existing = exact[0] default null
// Today in UTC, yyyy-MM-dd.
var today = now() as String {format: "yyyy-MM-dd"}
// Discover description written on create (never overwrites an existing Account's Description).
var description = "ARIA discover – " ++ today
  ++ ", score: " ++ ((req.score default null) as String default "unknown")
  ++ ", tier: "  ++ ((req.tier  default null) as String default "unknown")
---
{
  // "update" when an exact match exists, "create" otherwise.
  accountAction: if (existing != null) "update" else "create",
  // On update: only the Id (we never overwrite a rep's Name or Description).
  // On create: full set of discover fields; Rating is always Cold (no signals at save time).
  account: if (existing != null)
      {Id: existing.Id}
    else
      {Name: req.company as String, Website: d, Rating: "Cold", Description: description},
  // Id of the matched record (null when creating).
  existingId: existing.Id default null,
  // Count of exact matches (> 1 means duplicates already exist in Salesforce).
  duplicates: sizeOf(exact)
}
