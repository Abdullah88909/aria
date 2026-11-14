%dw 2.0
// Check the body of POST /api/v1/icp/score (1-10 domains) or POST /api/v1/signals (1-5 domains, vars.maxDomains = 5).
// ICP scoring may also send an optional "icp" (custom ICP) or "profile" (saved ICP name); they are passed through and checked later.
// Uses the same domain tidy-up and check as validate-tool-calls.dwl (a test keeps the two in step).
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Most domains in one request.
var maxDomains = vars.maxDomains default 10
// Longest domain Mule accepts (the internet's own limit).
var maxDomainLength = 253
// Tidy a domain: trim, lower-case, drop "http(s)://", "www." and anything after the first "/" (same as validate-tool-calls.dwl).
fun tidyDomain(s) = ((lower(trim(s)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// A valid domain: parts of letters/digits/hyphens joined by dots, ending in a 2-63 letter suffix (same as validate-tool-calls.dwl).
fun isDomain(d) = (sizeOf(d) <= maxDomainLength) and (d matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/)
// Read the body safely; anything unreadable becomes null.
var body = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload).result default null
// The domains list, or null if missing or not a list.
var list = if ((body is Object) and (body.domains is Array)) body.domains else null
// Each entry tidied (non-text entries become null).
var tidied = if (list == null) [] else (list map ((d) -> if (d is String) tidyDomain(d as String) else null))
// Entries that are not valid domains, shown back (cut to 60 characters).
var bad = (list default []) filter ((d, i) -> (tidied[i] == null) or (not isDomain(tidied[i] as String))) map ((d) -> do { var t = (try(() -> d as String).result default "?") as String --- if (sizeOf(t) > 60) t[0 to 59] else t })
---
// Not JSON, or no "domains" list.
if (list == null) {ok: false, error: "INVALID_REQUEST", message: "Send JSON like {\"domains\": [\"stripe.com\"]}."}
// Empty or too many.
else if ((sizeOf(list) < 1) or (sizeOf(list) > maxDomains)) {ok: false, error: "INVALID_REQUEST", message: "domains must hold 1 to " ++ (maxDomains as String) ++ " entries."}
// Some entries are not domains.
else if (not isEmpty(bad)) {ok: false, error: "INVALID_DOMAIN", message: "Each entry must be a web domain like example.com.", invalid: bad}
// All good: tidied domains, repeats removed, first order kept.
else {ok: true, domains: (tidied distinctBy ((d) -> d)) map ((d) -> d as String), icp: body.icp default null, profile: body.profile default null}
