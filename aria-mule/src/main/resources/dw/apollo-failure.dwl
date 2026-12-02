%dw 2.0
// Turn provider failures into fixed, safe messages; never return the provider body.
output application/java
import try from dw::Runtime
// The connector supplies the HTTP status even for an unmapped response such as 422.
var status = vars.apolloStatus default 0
// Error bodies may be JSON, text, or empty; parsing failure must not cause another error.
var parsed = try(() -> if (payload is String or payload is Binary) read(payload, "application/json") else payload)
var body = if (parsed.success and parsed.result is Object) parsed.result else {}
// Inspect only known textual error fields, not company data or arbitrary nested values.
var detail = lower((([body.error, body.message, body.error_code] filter ((v) -> v is String)) map ((v) -> v as String)) joinBy " ")
// Claim exhausted credits only when the provider explicitly says so.
var credits = (detail contains "credit") and (detail matches /(?s).*(insufficient|exhausted|not enough|out of credits|no credits|credit limit reached).*/)
---
if (credits) {reason:"credits", message:"Apollo reports insufficient credits for this lookup. Add credits or wait for renewal, then retry."}
else if (status == 429) {reason:"rate_limit", message:"Apollo's request limit was reached. Wait before retrying the contact lookup."}
else if (status == 401 or status == 403) {reason:"access", message:"Apollo denied API access. Check the runtime API key and its permissions before retrying."}
else if (status == 422) {reason:"rejected", message:"Apollo rejected the company or contact lookup. Check Apollo API access and available credits before retrying."}
else {reason:"unavailable", message:"Apollo contact lookup is unavailable. Try again later; if it persists, check Apollo API access and credits."}
