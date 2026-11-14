%dw 2.0
// Check the body of POST /api/v1/icp/propose: {businessDescription (required, 20-2000 characters), level? (broad | balanced | strict)}.
// Output: {ok: true, description, level} or {ok: false, message}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Shortest description that gives the AI enough to work with.
var minChars = 20
// Longest description accepted (keeps AI cost and abuse small).
var maxChars = 2000
// The allowed levels: broad = more companies fit, strict = only close fits; balanced is the default.
var levels = ["broad", "balanced", "strict"]
// Read the body's media type, for example "application/json; charset=UTF-8" (empty if unknown).
var mediaType = lower((payload.^mimeType default "") as String)
// Try to read the body; broken JSON becomes success=false instead of a crash.
var parsed = try(() -> payload)
// The body, only if reading worked.
var body = if (parsed.success) parsed.result else null
// The description field, only if the body is an object.
var d = if (body is Object) body.businessDescription else null
// The level field as tidy lower-case text, or the default when missing.
var lv = if ((body is Object) and (body.level != null)) (if (body.level is String) lower(trim(body.level as String)) else "?") else "balanced"
---
// Only JSON bodies are accepted.
if (not (mediaType contains "json")) {ok: false, message: "Send a JSON body with Content-Type: application/json."}
// Not a JSON object.
else if (not (body is Object)) {ok: false, message: "Body must be a JSON object like {\"businessDescription\": \"...\", \"level\": \"balanced\"}."}
// Description missing or not text.
else if (not (d is String)) {ok: false, message: "Field businessDescription must be a string."}
// Description too short.
else if (sizeOf(trim(d as String)) < minChars) {ok: false, message: "Field businessDescription must be at least " ++ (minChars as String) ++ " characters."}
// Description too long.
else if (sizeOf(d as String) > maxChars) {ok: false, message: "Field businessDescription must be at most " ++ (maxChars as String) ++ " characters."}
// Unknown level.
else if (not (levels contains lv)) {ok: false, message: "Field level must be one of: broad, balanced, strict."}
// All fine.
else {ok: true, description: trim(d as String), level: lv}
