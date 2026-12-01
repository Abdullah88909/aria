%dw 2.0
output application/java
// Only use an origin URL as a company identity. A path can describe a third-party company.
fun ownSite(url) = (url is String) and (lower(trim(url)) matches /^https?:\/\/[^\/?#]+\/?(?:[?#].*)?$/)
---
if (not (payload.results is Array))
  {ok:false, status:502, error:"BAD_PROVIDER_REPLY", message:"Company search returned no readable result list."}
else {
  ok:true,
  rows: payload.results map ((r) -> if (r is Object and ownSite(r.url)) {domain:r.url, name:r.title} else {domain:null}),
  resultsReturned: sizeOf(payload.results),
  quota:null
}
