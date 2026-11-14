%dw 2.0
// Check the body of POST /api/v1/ask and say whether it is usable.
// Produce a plain Mule object (not JSON text) so the flow can read .ok and .question.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Read the body's media type, e.g. "application/json; charset=UTF-8" (empty if unknown).
var mediaType = lower((payload.^mimeType default "") as String)
// Try to read the whole body; broken JSON becomes success=false instead of a crash.
var parsed = try(() -> payload)
// The body itself, only if reading worked.
var body = if (parsed.success) parsed.result else null
// The question field, only if the body is a JSON object.
var q = if (body is Object) body.question else null
---
// Only JSON bodies are accepted (caller must send Content-Type: application/json).
if (not (mediaType contains "json")) {ok: false, message: "Send a JSON body with Content-Type: application/json."}
// Body was broken JSON, or was JSON but not an object like {...}.
else if (not (body is Object)) {ok: false, message: "Body must be a JSON object like {\"question\": \"...\"}."}
// question is missing or is not text.
else if (not (q is String)) {ok: false, message: "Field question must be a string."}
// question is empty or only spaces.
else if (isEmpty(trim(q))) {ok: false, message: "Field question must not be empty."}
// question is too long; this keeps cost and abuse small.
else if (sizeOf(q) > 2000) {ok: false, message: "Field question must be at most 2000 characters."}
// Everything is fine: keep the question for the next step.
else {ok: true, question: q}
