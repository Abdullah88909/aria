%dw 2.0
// AC-060: validate the body of POST /api/v1/account/create.
// Accepts {domain (required), company (required, ≤ 255 chars), score? (number|null), tier? (string ≤ 3 chars|null)}.
// Output: {ok: true, domain, company, score, tier} or {ok: false, message}.
output application/java
// Bring in "try".
import try from dw::Runtime
// Read media type.
var mediaType = lower((payload.^mimeType default "") as String)
// Try to parse the body.
var parsed = try(() -> payload)
// Body only if it is an object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else null
// Tidy a domain: lower-case, trim, strip scheme, www., and path.
fun tidyDomain(s) = ((lower(trim(s)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// Tidied domain, or null if the field is not a string.
var domain = if (body.domain is String) tidyDomain(body.domain as String) else null
// Company name, trimmed.
var company = if (body.company is String) trim(body.company as String) else null
// Optional score: number or null only.
var scoreRaw = body.score
var scoreOk = (scoreRaw == null) or (scoreRaw is Number)
// Optional tier: string of at most 3 chars or null only; upper-cased for normalisation.
var tierRaw = body.tier
var tier = if (tierRaw is String) upper(trim(tierRaw as String)) else null
var tierOk = (tierRaw == null) or ((tierRaw is String) and (sizeOf(tier) >= 1) and (sizeOf(tier) <= 3))
---
// Content-Type must be JSON.
if (not (mediaType contains "json"))
    {ok: false, message: "Send a JSON body with Content-Type: application/json."}
// Body must be an object.
else if (body == null)
    {ok: false, message: "Body must be a JSON object like {\"domain\": \"stripe.com\", \"company\": \"Stripe\"}."}
// domain is required and must be a valid web domain after tidying.
else if ((domain == null) or isEmpty(domain) or (not (domain matches /([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}/)))
    {ok: false, message: "Field domain must be a web domain like stripe.com."}
// company is required.
else if ((company == null) or isEmpty(company))
    {ok: false, message: "Field company is required."}
// company length cap.
else if (sizeOf(company) > 255)
    {ok: false, message: "Field company must be at most 255 characters."}
// score must be a number or null.
else if (not scoreOk)
    {ok: false, message: "Field score must be a number or null."}
// tier must be 1-3 chars or null.
else if (not tierOk)
    {ok: false, message: "Field tier must be a 1-3 character label like A or B, or null."}
// All good.
else {ok: true, domain: domain, company: company, score: if (scoreRaw is Number) scoreRaw else null, tier: tier}
