%dw 2.0
// Shrink Clay's company search reply to one short, capped profile for the AI.
// Uses only a company whose domain EXACTLY matches the one asked for (Clay can return a sub-brand such as trailhead.salesforce.com).
// 0.7.0: among exact-domain records it prefers the one whose name fits the domain (Salesforce), then the biggest. Sub-brands and related brands (Trailhead by Salesforce, Salesforce Ventures) are never used.
// A record with an unrelated name (for example a renamed company) is kept but carries a match_warning.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Longest text we keep for most fields.
var maxField = 200
// Longest company description we keep.
var maxDescription = 400
// Turn any value into text, or null if it is missing or unreadable.
fun toText(v) = if (v is String) v else if (v == null) null else (try(() -> v as String).result default null)
// Cut a text to a maximum length; null stays null.
fun cap(v, n) = do { var t = toText(v) --- if (t == null) null else if (sizeOf(t) > n) t[0 to (n - 1)] else t }
// Read the body: JSON is used directly; text or bytes are parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
// The body, only if it is a JSON object; otherwise an empty object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else {}
// The result list, only if it is a list; keep only real objects inside it.
var rows = (if (body.data is Array) body.data else []) filter ((r) -> r is Object)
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
// All rows Clay sent: earlier page(s) kept in vars.clayPrevRows (when we asked for more) plus this reply's rows.
var allRows = ((vars.clayPrevRows default []) ++ rows) filter ((r) -> r is Object)
// The searched domain (already checked).
var askedDomain = (vars.lookupDomain default vars.toolCall.query) as String
// The best company whose domain exactly matches the asked domain, or null.
var c = bestRow(allRows, askedDomain)
// True if its name fits the domain too.
var clear = (c != null) and nameMatches(c, askedDomain)
// How many records were on this registrable domain (all were skipped as sub-brands or related brands when nothing was picked).
var exactCount = sizeOf(sameRegRows(allRows, askedDomain))
// What Clay sent instead (up to 5, domain and name only), for the warning.
var others = (allRows map ((r) -> {domain: cap(r.domain, maxField), name: cap(r.name, maxField)})) filter ((x, i) -> i < 5)
// Clay's funding value (a number like 705300000, but it may also come as text).
var fundingRaw = c.total_funding_amount_range_usd
// Funding text with "$", commas and spaces removed, for numbers sent as text like "$705,300,000".
var fundingDigits = if (fundingRaw is String) ((fundingRaw as String) replace /[\$,\s]/ with "") else ""
// Funding as a number: a real number, or text made only of digits (and one optional decimal point); else null.
var fundingNumber = if (fundingRaw is Number) fundingRaw else if (fundingDigits matches /[0-9]{1,15}(\.[0-9]{1,2})?/) (fundingDigits as Number) else null
// Funding text that is not a plain number (for example a range like "$100M-$250M"), cut short; else null.
var fundingText = if ((fundingNumber == null) and (fundingRaw is String) and not isEmpty(trim(fundingRaw as String))) cap(trim(fundingRaw as String), maxField) else null
// The matched domain is the asked domain (they are equal after tidying).
var domain = askedDomain
---
// Clay sent companies, but none with this exact domain: not found, with a warning naming what came back (never scored or cached).
if ((c == null) and not isEmpty(allRows)) {found: false, domain: askedDomain, sources: [], match_warning: {message: if (exactCount > 0) "No Clay record for this domain is named like the domain (the records look like a sub-brand or related brand, a product, or a renamed company), so none was used and the company was not scored." else "Clay returned a different company for this domain, so it was not used.", requested: askedDomain, returned: others}}
// No company found: say so plainly (this is not an error).
else if (c == null) {found: false, domain: askedDomain, sources: []}
// Company found: keep a short profile.
else {
  // Yes, Clay found it.
  found: true,
  // Company name.
  name: cap(c.name, maxField),
  // Web domain.
  domain: domain,
  // Employee count band, for example "51-200 employees".
  size: cap(c.size, maxField),
  // Company type, for example "Privately Held".
  "type": cap(c."type", maxField),
  // Industry, for example "Software Development".
  industry: cap(c.industry, maxField),
  // Headquarters location text.
  location: cap(c.location, maxField),
  // Country.
  country: cap(c.country, maxField),
  // Annual revenue band as Clay reports it.
  annual_revenue: cap(c.annual_revenue, maxField),
  // Total funding in US dollars as a number (for example 705300000), or null.
  total_funding_usd: fundingNumber,
  // Funding as Clay's own text when it is not a plain number (for example a range), or null.
  total_funding_text: fundingText,
  // Where this profile came from, so the AI can cite it.
  data_source: "Clay company database",
  // Short company description, cut to maxDescription characters.
  description: cap(c.description, maxDescription),
  // LinkedIn page.
  linkedin_url: cap(c.linkedin_url, maxField),
  // The name does not fit the domain: warn (0.7.2: cannot happen any more, because only fitting names are picked; kept as a safety net).
  (match_warning: {message: "Clay's record for this domain is named '" ++ ((cap(c.name, maxField) default "unknown") as String) ++ "', which does not match the domain name (maybe a renamed company). Check before relying on it.", requested: askedDomain, returned: others}) if (not clear),
  // Web addresses to show as sources: the company site and LinkedIn page (blanks skipped).
  sources: (["https://" ++ domain, cap(c.linkedin_url, maxField) default ""]) filter ((u) -> not isEmpty(u))
}
