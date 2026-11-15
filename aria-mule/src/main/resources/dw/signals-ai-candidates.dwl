%dw 2.0
// 0.8.1 AI signal reader, step 1: the search results the AI may read, numbered R1..R12. Built by Mule, never by the AI.
// Only results about THIS company (domain root or trusted Clay name in the text), from the funding (<= 365 days), news (<= 90 days)
// and hiring searches. Input: vars.signalSearches, vars.account, vars.lookupDomain (vars.signalNowSec in tests).
output application/java
// Bring in "try" and "take".
import try from dw::Runtime
import take from dw::core::Arrays
// "Now" in seconds.
var nowSec = vars.signalNowSec default (now() as Number {unit: "seconds"})
// The Clay profile.
var p = if (vars.account.profile is Object) vars.account.profile else {}
// The domain and its first part.
var domain = lower((vars.lookupDomain default "") as String)
var root = (domain splitBy ".")[0] default domain
// Clay matched this company cleanly.
var trusted = (p.found default false) and (p.match_warning == null)
// The trusted Clay name in lower case.
var cname = if (trusted and (p.name is String)) lower(p.name as String) else ""
// Searchable text of one result.
fun textOf(r) = lower(((r.title default "") as String) ++ " " ++ ((r.snippet default "") as String) ++ " " ++ ((r.url default "") as String))
// About this company?
fun aboutUs(r) = ((sizeOf(root) >= 3) and (textOf(r) contains root)) or ((sizeOf(cname) >= 3) and (textOf(r) contains cname))
// Publish date in seconds (same formats as signals-detect.dwl), or null.
fun dateSec(r) = do {
  var d = if (r.published_date is String) trim(r.published_date as String) else ""
  var rfc = try(() -> (d as DateTime {format: "EEE, dd MMM yyyy HH:mm:ss z", locale: "en"}) as Number {unit: "seconds"}).result default null
  var iso = if (d matches /^[0-9]{4}-[0-9]{2}-[0-9]{2}.*/) (try(() -> ((d[0 to 9] ++ "T00:00:00Z") as DateTime) as Number {unit: "seconds"}).result default null) else null
  ---
  if (isEmpty(d)) null else (rfc default iso)
}
// Age in days, or null.
fun ageDays(r) = if (dateSec(r) == null) null else floor((nowSec - dateSec(r)) / 86400)
// YYYY-MM-DD, or null.
fun dayOf(r) = if (dateSec(r) == null) null else ((dateSec(r) as DateTime {unit: "seconds"}) as Date) as String {format: "yyyy-MM-dd"}
// One search's results.
fun resultsOf(s) = if ((s.ok default false) and (s.results is Array)) (s.results filter ((r) -> r is Object)) else []
// Cut text.
fun cut(t, n) = do { var s = (t default "") as String --- if (sizeOf(s) > n) s[0 to n - 1] else s }
// The searches.
var s = vars.signalSearches default {}
// Tag each result with the search it came from and keep the ones inside their window.
var pool = (resultsOf(s.funding) filter ((r) -> (ageDays(r) != null) and (ageDays(r) >= 0) and (ageDays(r) <= 365)) map ((r) -> r ++ {search: "funding"}))
  ++ (resultsOf(s.news) filter ((r) -> (ageDays(r) != null) and (ageDays(r) >= 0) and (ageDays(r) <= 90)) map ((r) -> r ++ {search: "news"}))
  ++ (resultsOf(s.hiring) map ((r) -> r ++ {search: "hiring"}))
// About this company, one per URL, at most 12.
var picked = take((pool filter ((r) -> aboutUs(r) and (r.url is String))) distinctBy ((r) -> r.url), 12)
---
{
  // Public companies: private funding rounds do not apply.
  isPublic: trusted and (p."type" is String) and (lower(p."type" as String) contains "public"),
  // The company name the AI should look for.
  company: if (trusted and (p.name is String)) p.name else domain,
  // R1..R12 with the text the AI may quote from.
  items: picked map ((r, i) -> {
    id: "R" ++ ((i + 1) as String),
    search: r.search,
    title: cut(r.title, 200),
    snippet: cut(r.snippet, 500),
    url: r.url,
    date: dayOf(r),
    age_days: ageDays(r)
  })
}
