%dw 2.0
// Turn a cached profile (JSON text from the cache) back into an object; anything odd becomes null (treated as "not cached").
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The cached text, or empty text.
var text = if (vars.cachedProfile is String) vars.cachedProfile as String else ""
// Parse it.
var parsed = if (isEmpty(text)) null else (try(() -> read(text, "application/json")).result default null)
---
// Use it only if it is a found profile for exactly this domain with no name warning.
if ((parsed is Object) and (parsed.found == true) and (parsed.match_warning == null) and (parsed.domain is String) and (lower(parsed.domain as String) == lower((vars.lookupDomain default "") as String))) parsed else null
