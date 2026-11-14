%dw 2.0
// Turn a failed provider call into ARIA's error: {ok: false, status, error, message}.
// Inputs: vars.clayError (timeout | unreachable | bad_reply | null), vars.clayStatus, payload (Clay's error body: {message}).
// Clay's message is a short validation text (for example "Unknown field 'x' for entity 'companies'"); it never holds keys.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Clay's message, cut to 300 characters, or null.
var clayMsg = do {
  // Parse the body.
  var b = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload).result default null
  // Its message text.
  var m = if ((b is Object) and (b.message is String)) (b.message as String) replace /[\r\n\t]+/ with " " else null
  ---
  if (m == null) null else if (sizeOf(m) > 300) m[0 to 299] else m
}
// Clay's status number.
var s = vars.clayStatus
---
// Could not reach Clay, or it was too slow.
// No provider configured (0.7.1).
if (vars.clayError == "no_provider") {ok: false, status: 501, error: "PROVIDER_NOT_AVAILABLE", message: "No company-search provider is configured."}
// Could not reach Clay.
else if ((vars.clayError == "timeout") or (vars.clayError == "unreachable")) {ok: false, status: 502, error: "PROVIDER_UNAVAILABLE", message: "Clay could not be reached (" ++ (vars.clayError as String) ++ ")."}
// Clay answered without a search id.
else if (vars.clayError == "bad_reply") {ok: false, status: 502, error: "PROVIDER_ERROR", message: "Clay's reply had no usable search id."}
// Bad or missing key.
else if ((s == 401) or (s == 403)) {ok: false, status: 502, error: "PROVIDER_AUTH_FAILED", message: "Clay refused the API key (status " ++ (s as String) ++ "). Check the clay.apiKey property."}
// Clay plan limit reached.
else if (s == 402) {ok: false, status: 429, error: "CLAY_QUOTA_EXCEEDED", message: "Clay says a plan limit was reached: " ++ (clayMsg default "no details")}
// Query not accepted (for example an unknown field or industry value).
else if (s == 400) {ok: false, status: 502, error: "PROVIDER_QUERY_REJECTED", message: "Clay rejected the search query: " ++ (clayMsg default "no details")}
// Too many requests.
else if (s == 429) {ok: false, status: 429, error: "PROVIDER_RATE_LIMITED", message: "Clay is rate limiting; try again in a minute."}
// Anything else.
else {ok: false, status: 502, error: "PROVIDER_ERROR", message: "Clay returned status " ++ ((s default "none") as String) ++ "."}
