%dw 2.0
import first from dw::core::Strings
output application/java
// The provider supplies every source URL. Model output can only refer to these pages by index.
var results = if (payload.results is Array) payload.results else []
---
results filter ((r) -> r is Object and r.url is String and (r.url matches /^https?:\/\/[a-zA-Z0-9.-]+(?:\/[^\s]*)?$/) and (r.text is String)) map ((r) -> {url:r.url,text:first(r.text, 4000)})
