%dw 2.0
// Turn provider rows into company profiles (same fields as clay-company-response.dwl) that the ICP scorer reads.
// Only rows with a real web domain are kept; repeats and exclude_domains (exact domain match after tidying) are dropped.
// Output: {candidates, dropped_no_domain, excluded}. Companies are NEVER added here, only taken from the provider.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The provider rows (from discover-provider-read.dwl).
var rows = vars.providerResult.rows default []
// Tidy a domain for comparing: lower-case, no http(s)://, no www., nothing after "/", "?", "#" or ":", no trailing dot.
fun normDomain(d) = if (d is String) (((((lower(trim(d as String)) replace /^[a-z]+:\/\// with "") replace /^www\./ with "") replace /[\/?#:].*$/ with "") replace /\.+$/ with "")) else ""
// A valid domain shape.
fun isDomain(d) = (sizeOf(d) <= 253) and (d matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/)
// Any value as text, or null.
fun toText(v) = if (v is String) v else if (v == null) null else (try(() -> v as String).result default null)
// Cut text to n characters; null stays null.
fun cap(v, n) = do { var t = toText(v) --- if (t == null) null else if (sizeOf(t) > n) t[0 to (n - 1)] else t }
// Funding as a number (number, or digits-only text), else null.
fun fundingNumber(v) = if (v is Number) v else do { var d = if (v is String) ((v as String) replace /[\$,\s]/ with "") else "" --- if (d matches /[0-9]{1,15}(\.[0-9]{1,2})?/) (d as Number) else null }
// Domains to leave out.
var excluded = (vars.discoverRequest.filters.exclude_domains default []) map ((d) -> normDomain(d))
// Rows with a valid domain, tidied.
var withDomain = (rows map ((r) -> r ++ {nd: normDomain(r.domain)})) filter ((r) -> isDomain(r.nd))
// Unique by domain, first one wins.
var unique = withDomain distinctBy ((r) -> r.nd)
// Not on the exclude list.
var kept = unique filter ((r) -> not (excluded contains r.nd))
---
{
  // Qualify the full candidate pool before applying the display limit.
  candidates: kept map ((c, i) -> {
    // Position in the provider's order (signals run only for the first few).
    discover_index: i,
    // Found in the provider.
    found: true,
    // Company name.
    name: cap(c.name, 200),
    // The tidied domain.
    domain: c.nd,
    // Employee band.
    size: cap(c.size, 200),
    // Company type.
    "type": cap(c."type", 200),
    // Industry.
    industry: cap(c.industry, 200),
    // HQ location.
    location: cap(c.location, 200),
    // Country.
    country: cap(c.country, 200),
    // Revenue band.
    annual_revenue: cap(c.annual_revenue, 200),
    // Total funding as a number, or null.
    total_funding_usd: fundingNumber(c.total_funding_amount_range_usd),
    // Where it came from.
    data_source: if (vars.discoverConfig.provider == "mock") "MOCK DATA (not real companies)" else if (vars.discoverConfig.provider == "exa") "Exa company search" else "Clay company database",
    // Short description.
    description: cap(c.description, 400),
    // LinkedIn page.
    linkedin_url: cap(c.linkedin_url, 200),
    // Sources.
    sources: (["https://" ++ c.nd, cap(c.linkedin_url, 200) default ""]) filter ((u) -> not isEmpty(u))
  }),
  // Rows without a usable domain (they still used quota).
  dropped_no_domain: sizeOf(rows) - sizeOf(withDomain),
  // Rows left out by exclude_domains.
  excluded: sizeOf(unique) - sizeOf(kept)
}
