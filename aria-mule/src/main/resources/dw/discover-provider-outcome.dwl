%dw 2.0
// The error outcome when the company-search provider failed, else null.
output application/java
// The provider's result.
var r = vars.providerResult default {}
---
// Worked: go on.
if (r.ok default false) null
// Failed: pass its status, code and message on.
else {ok: false, status: (r.status default 502) as Number, error: (r.error default "PROVIDER_ERROR") as String, message: (r.message default "The company-search provider failed.") as String}
