%dw 2.0
// The success outcome: the finished reply (vars.discoverResponse) written once as compact JSON text, for the HTTP reply and the cache.
output application/java
---
if ((vars.discoverRanked.provider_failures default 0) > 0 and vars.discoverRanked.provider_failures == vars.discoverRanked.evaluated) {ok:false,status:503,error:"FUNDING_PROVIDER_UNAVAILABLE",message:"This profile requires a verified funding stage. Apollo could not complete that check for any candidate. Retry the search."}
else if (not (vars.discoverResponse.results is Array and vars.discoverResponse.meta is Object)) {ok:false,status:502,error:"INVALID_DISCOVERY",message:"Discovery produced an unreadable response."} else {
  // Success.
  ok: true,
  // HTTP 200.
  status: 200,
  // The reply as JSON text.
  body: write(vars.discoverResponse, "application/json", {indent: false})
}
