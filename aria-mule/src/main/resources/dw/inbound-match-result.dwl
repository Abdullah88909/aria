%dw 2.0
// AC-069: classify inbound account match as confident or ambiguous.
// Uses the same domain-tidy logic as crm-records.dwl.
// Input: vars.inboundExtract.domain (bare domain), vars.accountMatches (SF LIKE query rows).
// Output: {match, account_id?, account_name?} or {match, reason, count?}.
output application/java
fun tidy(s) = ((lower(trim((s default "") as String)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
var d = vars.inboundExtract.domain
var exact = (vars.accountMatches default []) filter ((a) -> tidy(a.Website) == d)
---
if (sizeOf(exact) == 1)
    {match: "confident", account_id: exact[0].Id, account_name: (exact[0].Name default null)}
else if (sizeOf(exact) == 0)
    {match: "ambiguous", reason: "no_account"}
else
    {match: "ambiguous", reason: "multiple_accounts", count: sizeOf(exact)}
