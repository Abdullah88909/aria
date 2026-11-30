%dw 2.0
// Check the body of POST /api/v1/companies/discover (and the discover_companies tool):
// {profileId (required), limit (1-25, default 10), filters?: {regions?: [text], min_employees?: number, tiers?: [text], exclude_domains?: [domain]}}.
// Output: {ok: true, profileId, limit, filters} or {ok: false, message}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Most results one call may ask for (Clay quota is spent per result).
var maxLimit = vars.discoverMaxLimit default 100
// Try to read the body; broken JSON becomes success=false.
var parsed = try(() -> payload)
// The body, only if reading worked.
var body = if (parsed.success) parsed.result else null
// The filters object, or {} if not given.
var f = if ((body is Object) and (body.filters is Object)) body.filters else {}
// True for non-blank text up to n characters.
fun isText(v, n) = (v is String) and (not isEmpty(trim(v as String))) and (sizeOf(v as String) <= n)
// Tidy a domain the same way as the tool validator: trim, lower-case, no http(s)://, no www., nothing after "/".
fun tidyDomain(s) = ((lower(trim(s as String)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// A valid domain: letters/digits/hyphens parts joined by dots, ending in a 2-63 letter suffix.
fun isDomain(d) = (sizeOf(d) <= 253) and (d matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/)
// The limit: default 10.
var limit = if ((body is Object) and (body.limit != null)) body.limit else 10
// True if a list field is missing or a list of 1..n items that each pass the test.
fun listOk(v, n, test) = (v == null) or ((v is Array) and (sizeOf(v) <= n) and isEmpty(v filter ((x) -> not test(x))))
---
// Not a JSON object.
if (not (body is Object)) {ok: false, message: "Body must be a JSON object like {\"profileId\": \"fintech\", \"limit\": 10}."}
// profileId missing or not text.
else if (not isText(body.profileId, 40)) {ok: false, message: "Field profileId must be a saved ICP profile name (or default)."}
// limit not a whole number in range.
else if ((not (limit is Number)) or ((limit as Number) != floor(limit as Number)) or (limit < 1) or (limit > maxLimit)) {ok: false, message: "Field limit must be a whole number from 1 to " ++ (maxLimit as String) ++ "."}
// filters given but not an object.
else if ((body.filters != null) and not (body.filters is Object)) {ok: false, message: "Field filters must be an object."}
// regions: up to 30 country names.
else if (not listOk(f.regions, 30, (x) -> isText(x, 60))) {ok: false, message: "filters.regions must be a list of up to 30 country names (each up to 60 characters)."}
// min_employees: whole number 0 or more.
else if ((f.min_employees != null) and not ((f.min_employees is Number) and (f.min_employees >= 0) and ((f.min_employees as Number) == floor(f.min_employees as Number)))) {ok: false, message: "filters.min_employees must be a whole number 0 or more."}
// tiers: up to 6 tier names.
else if (not listOk(f.tiers, 6, (x) -> isText(x, 3))) {ok: false, message: "filters.tiers must be a list of up to 6 tier names like A or B."}
// exclude_domains: up to 100 web domains.
else if (not listOk(f.exclude_domains, 100, (x) -> (x is String) and isDomain(tidyDomain(x)))) {ok: false, message: "filters.exclude_domains must be a list of up to 100 web domains like example.com."}
// All fine: keep tidy values.
else {
  // Yes.
  ok: true,
  // Profile name, trimmed and lower-case (checked again by icp-profile-name.dwl).
  profileId: lower(trim(body.profileId as String)),
  // Number of companies to ask for.
  limit: limit as Number,
  // Tidy filters (null when not given).
  filters: {
    // Country names (trimmed), or null.
    regions: if (f.regions is Array) (f.regions map ((x) -> trim(x as String))) else null,
    // Smallest employee count, or null.
    min_employees: f.min_employees default null,
    // Tier names in upper case, or null.
    tiers: if (f.tiers is Array) (f.tiers map ((x) -> upper(trim(x as String)))) else null,
    // Domains to leave out, tidied, or null.
    exclude_domains: if (f.exclude_domains is Array) ((f.exclude_domains map ((x) -> tidyDomain(x))) distinctBy ((d) -> d)) else null
  }
}
