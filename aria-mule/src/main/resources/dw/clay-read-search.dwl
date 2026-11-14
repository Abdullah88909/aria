%dw 2.0
// Read the search id from Clay's "create a search" reply; anything odd becomes null.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Read the body: JSON is used directly; text or bytes are parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
// The body, only if it is a JSON object; otherwise an empty object.
var body = if (parsed.success and (parsed.result is Object)) parsed.result else {}
// The search id, only if it is short text made of safe characters (it goes into the next URL path).
// The search id: search_id (documented), or searchId / id just in case (0.7.1).
var rawId = body.search_id default body.searchId default body.id
// The id, only if it is short safe text (letters, digits, "_" and "-"), else null.
var id = if ((rawId is String) and ((rawId as String) matches /[A-Za-z0-9_\-]{1,100}/)) rawId as String else null
---
{
  // The safe search id, or null if Clay sent something unexpected.
  searchId: id
}
