%dw 2.0
// After a Clay "run the search" reply: did we get a clear match (exact domain AND a name that fits the domain), and is it worth asking for more results?
// Same domain tidy-up as clay-company-response.dwl (a test keeps the two in step).
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// ---- Clay match helpers: same text in clay-pick-match.dwl and clay-company-response.dwl (a test keeps them identical) ----
// Tidy a domain for comparing: lower-case, no spaces, no http(s)://, no www., nothing after "/", "?" or ":", no trailing dot.
fun normDomain(d) = if (d is String) (((((lower(trim(d as String)) replace /^[a-z]+:\/\// with "") replace /^www\./ with "") replace /[\/?#:].*$/ with "") replace /\.+$/ with "")) else ""
// Second-level labels used under 2-letter country endings (so "acme.co.uk" stays whole).
var countrySecondLevels = ["co", "com", "org", "net", "ac", "gov", "edu", "ne", "or"]
// The registrable domain (0.7.1): the name a company registers, for example salesforce.com from help.salesforce.com, acme.co.uk from shop.acme.co.uk.
fun regDomain(d) = do {
  // The domain's parts, for example ["help", "salesforce", "com"].
  var parts = (normDomain(d) splitBy ".") filter ((x) -> not isEmpty(x))
  // How many parts.
  var n = sizeOf(parts)
  ---
  // Fewer than 2 parts: not a domain.
  if (n < 2) ""
  // Country ending with a second level (co.uk, com.au): keep the last 3 parts.
  else if ((n >= 3) and (sizeOf(parts[-1]) == 2) and (countrySecondLevels contains parts[-2])) (parts[-3 to -1] joinBy ".")
  // Otherwise keep the last 2 parts.
  else (parts[-2 to -1] joinBy ".")
}
// The domain's root name: the first part of its registrable domain, for example "salesforce" from help.salesforce.com.
fun domainRoot(d) = (regDomain(d) splitBy ".")[0] default ""
// The root squeezed for comparing names (no hyphens), for example "t-mobile" -> "tmobile".
fun rootKey(d) = domainRoot(d) replace /-/ with ""
// Words ignored when comparing a company name with the domain (legal endings and similar).
var nameFillers = ["inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "llc", "plc", "gmbh", "ag", "sa", "the", "com", "hq", "group", "holdings"]
// Plain company-name endings that do NOT make a sub-brand ("Salesforce Technologies" is still Salesforce; "Salesforce Ventures" is not).
var genericEndings = ["technologies", "technology", "tech", "software", "systems", "solutions", "international", "intl", "global", "worldwide", "services", "enterprises", "industries", "usa", "us", "america", "americas", "university", "college", "institute", "academy"]
// A name's words: lower-case letters and digits, filler words removed ("Salesforce, Inc." -> ["salesforce"]).
fun nameWords(n) = if (n is String) ((lower(n as String) splitBy /[^a-z0-9]+/) filter ((w) -> (not isEmpty(w)) and (not (nameFillers contains w)))) else []
// A name squeezed for comparing: its words joined ("Salesforce, Inc." -> "salesforce").
fun squeezeName(n) = nameWords(n) joinBy ""
// True if a record's name looks like a sub-brand, for example "Trailhead by Salesforce".
fun looksSubBrand(r) = (r.name is String) and (lower(r.name as String) matches /.*\s(by|from)\s.*/)
// Accept the domain root or the exact domain as a name (Eon.io); domain ownership is checked separately.
fun nameEquals(r, d) = (sizeOf(rootKey(d)) > 0) and ((squeezeName(r.name) == rootKey(d)) or ((r.name is String) and (normDomain(r.name) == normDomain(d)))) and (not looksSubBrand(r))
// True if the name STARTS with the domain root (case-insensitive, whole words) and the rest are only plain endings, for example "Salesforce Technologies".
fun nameStarts(r, d) = do {
  // The record's words.
  var w = nameWords(r.name)
  // Try the first 1, 2 or 3 words as the root ("Hub Spot" also fits hubspot.com).
  var fits = ((1 to 3) as Array) filter ((k) -> (k < sizeOf(w)) and ((w[0 to (k - 1)] joinBy "") == rootKey(d)) and isEmpty(w[k to -1] filter ((x) -> not (genericEndings contains x))))
  ---
  // A root is needed, no "X by Y", and at least one way fits.
  (sizeOf(rootKey(d)) > 0) and (not looksSubBrand(r)) and (not isEmpty(fits))
}
// 0.9.3: little words skipped when building initials ("Massachusetts Institute of Technology" -> "mit").
var acronymSkips = ["of", "at", "and", "in", "for", "de"]
// 0.9.3: true if the domain root is the name's initials, for example asu.edu for "Arizona State University" (common for colleges).
fun nameAcronym(r, d) = do {
  // The name's words without the little ones.
  var w = nameWords(r.name) filter ((x) -> not (acronymSkips contains x))
  ---
  // A root of 2+ letters, 2+ words, no "X by Y", and the first letters spell the root.
  (sizeOf(rootKey(d)) >= 2) and (sizeOf(w) >= 2) and (not looksSubBrand(r)) and (((w map ((x) -> x[0])) joinBy "") == rootKey(d))
}
// True if a record's name fits the domain: equals the root, starts with it followed only by plain endings, or (0.9.3) is spelled by its initials.
fun nameMatches(r, d) = nameEquals(r, d) or nameStarts(r, d) or nameAcronym(r, d)
// True if a record is a sub-brand or related brand: "X by Y", or a name that contains the root but does not fit it ("Salesforce Ventures", "Trailhead Salesforce").
fun relatedBrand(r, d) = looksSubBrand(r) or ((sizeOf(rootKey(d)) > 0) and (squeezeName(r.name) contains rootKey(d)) and (not nameMatches(r, d)))
// Lower end of an employee band ("5,001-10,000" -> 5001, "10,001+" -> 10001); 0 if unreadable.
fun empLow(v) = if (v is Number) v else if (v is String) do { var g = ((v as String) replace /,/ with "") match /^\s*([0-9]+).*$/ --- if (isEmpty(g)) 0 else g[1] as Number } else 0
// Multiplier for a money letter: K, M, B, T.
fun moneyTimes(l) = if (l == "K") 1000 else if (l == "M") 1000000 else if (l == "B") 1000000000 else if (l == "T") 1000000000000 else 1
// Lower end of a revenue band ("$1B+" -> 1000000000, "10B-100B" -> 10000000000); 0 if unreadable.
fun revLow(v) = if (v is Number) v else if (v is String) do { var g = ((upper(v as String) replace /USD/ with "") replace /[\$,\s<]/ with "") match /^([0-9]+(?:\.[0-9]+)?)([KMBT]?).*$/ --- if (isEmpty(g)) 0 else (g[1] as Number) * moneyTimes(g[2] default "") } else 0
// Records whose domain exactly matches the asked domain.
fun exactRows(rows, d) = rows filter ((r) -> normDomain(r.domain) == normDomain(d))
// Records on the same registrable domain (salesforce.com and help.salesforce.com both count for salesforce.com).
fun sameRegRows(rows, d) = rows filter ((r) -> (regDomain(d) != "") and (regDomain(r.domain) == regDomain(d)))
// How well a name fits: 0 = equals the root, 1 = root plus plain endings or (0.9.3) initials, 2 = something else (maybe a renamed company).
fun nameRank(r, d) = if (nameEquals(r, d)) 0 else if (nameStarts(r, d) or nameAcronym(r, d)) 1 else 2
// The best record (0.7.2), or null. Only records named like the domain are used: the name equals the root, or the root plus plain endings.
// Never a sub-brand, related brand or differently named record ("Einstein Analytics" or even a renamed company like Meta for facebook.com).
// Order: name equals root first, then root plus plain endings; within each, the exact domain before a sub-domain, then the most employees, then the most revenue.
fun bestRow(rows, d) = do {
  // Same registrable domain, not a sub-brand or related brand, AND named like the domain (0.7.2: other names, even on the exact domain, are never used).
  var usable = (sameRegRows(rows, d) filter ((r) -> not relatedBrand(r, d))) filter ((r) -> nameRank(r, d) < 2)
  ---
  // Sort key: name fit and domain fit first (big steps), then size (employees count far more than revenue; revenue is capped).
  (usable orderBy ((r) -> ((nameRank(r, d) * 2) + (if (normDomain(r.domain) == normDomain(d)) 0 else 1)) * 1000000000000000000000000000000 - ((empLow(r.size) * 1000000000000000) + min([revLow(r.annual_revenue), 999999999999999]))))[0] default null
}
// ---- end of Clay match helpers ----
// Read the body: JSON is used directly; text or bytes are parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
// The body, only if it is a JSON object; otherwise an empty object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else {}
// This reply's rows (real objects only).
var rows = (if (body.data is Array) body.data else []) filter ((r) -> r is Object)
// Earlier rows plus this reply's rows.
var allRows = ((vars.clayPrevRows default []) ++ rows) filter ((r) -> r is Object)
// The best exact-domain record so far, or null.
var best = bestRow(allRows, vars.lookupDomain)
// True if one row has exactly the asked domain.
var matched = best != null
// True if the best record's name also fits the domain (for example "Salesforce" for salesforce.com, not "Trailhead by Salesforce").
var clear = matched and nameMatches(best, vars.lookupDomain)
---
{
  // All rows so far (kept so a second page can be added to them).
  rows: allRows,
  // Exact domain match found?
  matched: matched,
  // Exact domain and a fitting name?
  clearMatch: clear,
  // Ask Clay's iterator for more results (clay.lookup.extraResults, default 9) only when: no clear match, Clay sent something, Clay says there is more, and we have not asked before.
  needMore: (not clear) and (not isEmpty(allRows)) and (body.has_more == true) and (vars.clayPrevRows == null)
}
