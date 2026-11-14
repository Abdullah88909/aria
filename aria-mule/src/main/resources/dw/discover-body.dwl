%dw 2.0
// The success outcome: the finished reply (vars.discoverResponse) written once as compact JSON text, for the HTTP reply and the cache.
output application/java
---
{
  // Success.
  ok: true,
  // HTTP 200.
  status: 200,
  // The reply as JSON text.
  body: write(vars.discoverResponse default {results: [], meta: {}}, "application/json", {indent: false})
}
