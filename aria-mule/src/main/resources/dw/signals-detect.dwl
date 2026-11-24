%dw 2.0
// Decide the 6 buying signals for one account with fixed keyword and date rules (no AI).
// Input: vars.account (Clay profile), vars.lookupDomain, vars.signalSearches {news, funding, hiring, tech} each {ok, reason?, results?}.
// Each signal: {signal, status (detected | not_detected | not_available), strength 0-3, evidence, source_url, as_of, rule}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// "Now" in seconds (tests may pin it with vars.signalNowSec).
var nowSec = vars.signalNowSec default (now() as Number {unit: "seconds"})
// The Clay profile (empty if none).
var p = if (vars.account.profile is Object) vars.account.profile else {}
// The checked domain.
var domain = lower((vars.lookupDomain default "") as String)
// The domain's first part, for example "stripe" (used to spot pages about this company).
var root = (domain splitBy ".")[0] default domain
// True if Clay found this company and its name fits the domain (no match_warning).
var trusted = (p.found default false) and (p.match_warning == null)
// The Clay company name in lower case (only when trusted).
var cname = if (trusted and (p.name is String)) lower(p.name as String) else ""
// The words that name this company: the domain root and the first word of the Clay name (3+ letters each).
var subjectWords = ([root, ((cname splitBy /[^a-z0-9]+/) filter ((w) -> not isEmpty(w)))[0] default ""] filter ((w) -> sizeOf(w) >= 3)) distinctBy ((w) -> w)
// A web address's host, tidied (lower-case, no http(s)://, no www., no path).
fun hostOf(u) = if (u is String) ((((lower(trim(u as String)) replace /^[a-z]+:\/\// with "") replace /^www\./ with "") replace /[\/?#:].*$/ with "")) else ""
// A title's words in lower case (letters and digits only).
fun titleWords(r) = (lower((r.title default "") as String) splitBy /[^a-z0-9]+/) filter ((w) -> not isEmpty(w))
// True if the title names this company as a whole word.
fun titleNamesUs(r) = not isEmpty(titleWords(r) filter ((w) -> subjectWords contains w))
// Cut evidence text to 200 characters.
fun cut(t) = do { var s = (t default "") as String --- if (sizeOf(s) > 200) s[0 to 199] else s }
// One result's searchable text in lower case.
fun textOf(r) = lower(((r.title default "") as String) ++ " " ++ ((r.snippet default "") as String) ++ " " ++ ((r.url default "") as String))
// True if a result is about this company (mentions its domain root or Clay name).
fun aboutUs(r) = ((sizeOf(root) >= 3) and (textOf(r) contains root)) or ((sizeOf(cname) >= 3) and (textOf(r) contains cname))
// A publish date as seconds, from "Tue, 11 Mar 2025 17:00:00 GMT" or "2025-03-11..."; null if unreadable.
fun dateSec(r) = do {
  // The date text.
  var d = if (r.published_date is String) trim(r.published_date as String) else ""
  // Try the RFC 1123 form, then a plain YYYY-MM-DD at the start.
  var rfc = try(() -> (d as DateTime {format: "EEE, dd MMM yyyy HH:mm:ss z", locale: "en"}) as Number {unit: "seconds"}).result default null
  // ISO date at the start of the text.
  var iso = if (d matches /^[0-9]{4}-[0-9]{2}-[0-9]{2}.*/) (try(() -> ((d[0 to 9] ++ "T00:00:00Z") as DateTime) as Number {unit: "seconds"}).result default null) else null
  ---
  if (isEmpty(d)) null else (rfc default iso)
}
// Age in whole days, or null if undated.
fun ageDays(r) = if (dateSec(r) == null) null else floor((nowSec - dateSec(r)) / 86400)
// A date as YYYY-MM-DD, or null.
fun dayOf(r) = if (dateSec(r) == null) null else ((dateSec(r) as DateTime {unit: "seconds"}) as Date) as String {format: "yyyy-MM-dd"}
// One search's results (empty if failed).
fun resultsOf(s) = if ((s.ok default false) and (s.results is Array)) (s.results filter ((r) -> r is Object)) else []
// Short reason a search failed.
fun failReason(s) = "Web search failed (" ++ ((s.reason default "unknown") as String) ++ "), so this signal is unknown."
// Money as short text, for example 705300000 -> "$705.3M".
fun money(n) = if (n >= 1000000000) "\u0024" ++ ((n / 1000000000) as String {format: "#,##0.#"}) ++ "B" else if (n >= 1000000) "\u0024" ++ ((n / 1000000) as String {format: "#,##0.#"}) ++ "M" else "\u0024" ++ (n as String {format: "#,##0"})
// A not_available signal with its reason.
fun notAvailable(name, reason, rule) = {signal: name, status: "not_available", strength: 0, evidence: cut(reason), source_url: null, as_of: null, rule: rule}
// The searches (each {ok, reason?, results?}).
var s = vars.signalSearches default {}

// 1) funding: news (last 365 days) where THIS company raises money, else Clay's total funding (undated). Public companies: not applicable.
var fundingRule = "Private companies only. A news title (last 365 days) where the company's name comes 1-4 words before raise/raises/raised/raising/funding/series/valuation/valued/tender, with no word like backed/led/invests/CEO/says in between; stock-price, IPO, earnings and market titles are ignored. 3 if within 90 days, 2 if within 365. Else Clay total funding only: 1. Clay type 'Public Company' gives not_detected (private funding not applicable)."
// Words that mean money was raised privately; the company must come just before one ("IPO" is not one: it is a market event).
var raiseWords = ["raise", "raises", "raised", "raising", "funding", "series", "valuation", "valued", "tender"]
// Words that, between the company and the raise word, mean someone else is raising (for example "Salesforce-backed Anthropic raises").
var blockWords = ["backed", "led", "leads", "invests", "invested", "investor", "investors", "ventures", "rival", "rivals", "and", "vs", "says", "said", "ceo", "like", "after", "as", "for", "in", "on"]
// Title words that mark stock-price, IPO, earnings or market stories (never funding).
var stockTitle = /\b(surges?|surged|soars?|soared|jumps?|jumped|plunges?|plunged|tumbles?|tumbled|slides?|slid|rall(y|ies|ied)|shares|stocks?|earnings|quarter|quarterly|q[1-4]|guidance|eps|price target|analysts?|nyse|nasdaq|dividend|buyback|ipo|initial public offering|goes public|going public|public offering|listing|spac|market cap|market value|market capitali[sz]ation|stock market|wall street|trading|s&p|dow jones)\b/
// True if the title says this company raised money: its name 1-4 words before a raise word, nothing blocking in between.
fun weRaise(r) = do {
  // The title's words.
  var ws = titleWords(r)
  ---
  not isEmpty((ws map ((w, i) -> i)) filter ((i) -> (subjectWords contains ws[i]) and not isEmpty([1, 2, 3, 4] filter ((k) -> ((i + k) < sizeOf(ws)) and (raiseWords contains ws[i + k]) and isEmpty(ws filter ((w, j) -> (j > i) and (j < i + k) and (blockWords contains w)))))))
}
// True if Clay says this is a public company (only when the record is trusted).
var isPublic = trusted and (p."type" is String) and (lower(p."type" as String) contains "public")
// Matching funding articles, newest first.
var fundingHits = (resultsOf(s.funding) filter ((r) -> (ageDays(r) != null) and (ageDays(r) <= 365) and (not (lower((r.title default "") as String) contains stockTitle)) and weRaise(r))) orderBy ((r) -> ageDays(r))
// Clay's total funding number, if any (only when trusted).
var clayFunding = if (trusted and (p.total_funding_usd is Number)) p.total_funding_usd else null
// The funding signal.
var funding = if (isPublic) {signal: "funding", status: "not_detected", strength: 0, evidence: cut("Public company (Clay type: " ++ (p."type" as String) ++ "); private funding rounds are not applicable, so funding is not counted."), source_url: null, as_of: null, rule: fundingRule}
  // Recent news where this company raised money.
  else if (not isEmpty(fundingHits)) {signal: "funding", status: "detected", strength: if (ageDays(fundingHits[0]) <= 90) 3 else 2, evidence: cut(fundingHits[0].title), source_url: fundingHits[0].url, as_of: dayOf(fundingHits[0]), rule: fundingRule}
  // No recent funding news, but Clay has a total funding figure.
  else if (clayFunding != null) {signal: "funding", status: "detected", strength: 1, evidence: cut("Clay lists total funding of " ++ money(clayFunding) ++ " (no date; may be out of date)." ++ (if (s.funding.ok default false) " No funding news found in the last 365 days." else " Funding news search failed.")), source_url: p.linkedin_url default null, as_of: null, rule: fundingRule}
  // Search failed and no Clay figure.
  else if (not (s.funding.ok default false)) notAvailable("funding", failReason(s.funding), fundingRule)
  // Nothing found.
  else {signal: "funding", status: "not_detected", strength: 0, evidence: "No news of this company raising money in the last 365 days and no Clay funding figure.", source_url: null, as_of: null, rule: fundingRule}

// 2) hiring_surge: pages about hiring at this company.
var hiringRule = "Pages about this company with a hiring word (hiring, careers, jobs, open roles/positions, recruiting). 0.9.1: careers pages alone are strength 1 however many there are, because every company has them; surge words (hiring spree, hiring surge, expanding team, doubling) make it 2. Only a hiring event the AI quoted and Mule verified can make it 3."
// Matching hiring pages (distinct web addresses).
var hiringHits = (resultsOf(s.hiring) filter ((r) -> aboutUs(r) and (textOf(r) contains /\b(hiring|careers|jobs|job openings|open roles|open positions|recruiting|join our team)\b/))) distinctBy ((r) -> r.url)
// Any surge words.
var surge = not isEmpty(hiringHits filter ((r) -> textOf(r) contains /hiring spree|hiring surge|expanding (its|the|our) team|doubl(e|ing) (its|the) (team|headcount)/))
// The hiring signal.
var hiring = if (not (s.hiring.ok default false)) notAvailable("hiring_surge", failReason(s.hiring), hiringRule)
  // Nothing about hiring.
  else if (isEmpty(hiringHits)) {signal: "hiring_surge", status: "not_detected", strength: 0, evidence: "No hiring pages about this company found.", source_url: null, as_of: null, rule: hiringRule}
  // Hiring pages found.
  else {signal: "hiring_surge", status: "detected", strength: if (surge) 2 else 1, evidence: cut((sizeOf(hiringHits) as String) ++ " hiring page(s)" ++ (if (surge) " with hiring-surge wording" else " (open roles exist; this alone is not a surge)") ++ ", e.g. " ++ ((hiringHits[0].title default "") as String)), source_url: hiringHits[0].url, as_of: dayOf(hiringHits[0]), rule: hiringRule}

// 3) tech_gaps: enterprise software this company uses, only from pages about the company itself, plus Clay technologies.
var techRule = "Enterprise SaaS (Salesforce, SAP, Oracle, Workday, ServiceNow, NetSuite, Microsoft Dynamics, HubSpot, Zendesk, Marketo) named on pages about the company itself: its own site, a job board page with its name in the title, or a vendor's customer story with its name in the title; plus Clay technologies if any. Other sites (for example integration consultants) and the company's own partner, integration, connector and marketplace pages are ignored. 1 vendor = 1, 2 = 2, 3+ = 3. The company's own name is never counted."
// Vendors and the pattern that finds each.
var vendors = [{name: "Salesforce", re: /\bsalesforce\b/}, {name: "SAP", re: /\bsap\b/}, {name: "Oracle", re: /\boracle\b/}, {name: "Workday", re: /\bworkday\b/}, {name: "ServiceNow", re: /\bservicenow\b/}, {name: "NetSuite", re: /\bnetsuite\b/}, {name: "Microsoft Dynamics", re: /microsoft dynamics|dynamics 365/}, {name: "HubSpot", re: /\bhubspot\b/}, {name: "Zendesk", re: /\bzendesk\b/}, {name: "Marketo", re: /\bmarketo\b/}]
// Vendors that are this company itself (salesforce.com never counts Salesforce).
var own = (vendors filter ((v) -> ((lower(v.name) replace " " with "") == root) or (lower(v.name) == cname))) map ((v) -> v.name)
// Job board hosts.
var jobBoards = /(^|.*\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|workable\.com)$/
// Vendor sites whose customer stories count.
var vendorSites = /(^|.*\.)(salesforce\.com|sap\.com|oracle\.com|workday\.com|servicenow\.com|netsuite\.com|microsoft\.com|hubspot\.com|zendesk\.com|adobe\.com|marketo\.com|mulesoft\.com)$/
// Why a page counts as being about this company, or null if it does not.
fun pageKind(r) = do {
  // The page's host.
  var h = hostOf(r.url)
  // The page's path in lower case.
  var path = lower((r.url default "") as String)
  ---
  if (isEmpty(h)) null
  // 0.7.6: the company's own partner, integration, connector or marketplace pages list tools it CONNECTS to, not tools it uses, so they never count.
  // 0.8.1: also its own product docs / developer / help sites, and any path segment ENDING in -apps, -integrations or -connectors (e.g. /use-stripe-apps/; a job like /sap-integration-architect/ still counts): they describe tools it INTEGRATES with.
  else if (((h == domain) or (h endsWith ("." ++ domain))) and ((path contains /\/(partners?|partner-network|technology-partners|integrations?|connectors?|marketplace|apps|app-directory|ecosystem)(\/|\?|#|$|-)/) or (path contains /\/([a-z0-9]+-)+(apps?|integrations?|connectors?|plugins?|extensions?)(\/|\?|#|$)/) or (h matches /^(partners?|marketplace|apps|integrations?|docs|developers?|dev|support|help|api|community)\..*/))) null
  // The company's own site or a sub-site (for example docs.stripe.com).
  else if ((h == domain) or (h endsWith ("." ++ domain))) "own site"
  // A job board page with the company's name in the title.
  else if ((h matches jobBoards) and titleNamesUs(r)) "job posting"
  // LinkedIn jobs page with the company's name in the title.
  else if ((h == "linkedin.com") and (path contains "/jobs") and titleNamesUs(r)) "job posting"
  // A vendor's customer story naming the company in the title.
  else if ((h matches vendorSites) and (path contains /customer|case-stud|success-stor/) and titleNamesUs(r)) "vendor customer story"
  // Anything else does not count.
  else null
}
// Pages about this company from the tech and hiring searches (no extra credits), each with its kind.
var techPages = ((resultsOf(s.tech) ++ resultsOf(s.hiring)) distinctBy ((r) -> r.url) map ((r) -> r ++ {kind: pageKind(r)})) filter ((r) -> r.kind != null)
// Clay technologies as lower-case text (rarely present).
var clayTech = lower(if (p.technologies is Array) (p.technologies map ((t) -> (t default "") as String)) joinBy ", " else ((p.technologies default "") as String))
// Vendors found, each with the first page that names it.
var techHits = (vendors filter ((v) -> not (own contains v.name))) map ((v) -> {name: v.name, page: (techPages filter ((r) -> lower(((r.title default "") as String) ++ " " ++ ((r.snippet default "") as String)) contains v.re))[0] default null, clay: clayTech contains v.re}) filter ((h) -> (h.page != null) or h.clay)
// Each vendor with the address that showed it (or Clay).
var vendorList = techHits map ((h) -> {vendor: h.name, url: h.page.url default null, via: h.page.kind default "Clay technologies"})
// The tech signal.
var tech = if (not isEmpty(techHits)) {signal: "tech_gaps", status: "detected", strength: min([3, sizeOf(techHits)]), evidence: cut("Mentions: " ++ ((techHits map ((h) -> h.name)) joinBy ", ")), source_url: (techHits filter ((h) -> h.page != null))[0].page.url default null, as_of: null, rule: techRule, vendors: vendorList}
  // Search failed and Clay has nothing.
  else if ((not (s.tech.ok default false)) and (not (s.hiring.ok default false))) notAvailable("tech_gaps", failReason(s.tech), techRule)
  // Nothing found (unknown, not proof they use none).
  else {signal: "tech_gaps", status: "not_detected", strength: 0, evidence: "No enterprise SaaS named on the company's own pages, job postings or vendor customer stories found (this does not prove they use none).", source_url: null, as_of: null, rule: techRule, vendors: []}

// 4) website_traffic: no free data source, so never guessed.
var traffic = notAvailable("website_traffic", "No free website-traffic data source is connected (tools like Similarweb are paid), so traffic is never estimated.", "Always not_available until a traffic data source is added.")

// 5) news_mentions: dated news about this company in the last 90 days.
var newsRule = "Dated news about this company in the last 90 days (undated or older items ignored). 0.9.1: being in the news is strength 1 however many articles there are, because large companies are always in the news; only a concrete business event the AI quoted and Mule verified makes it 2 or 3."
// Matching news, newest first.
var newsHits = ((resultsOf(s.news) filter ((r) -> aboutUs(r) and (ageDays(r) != null) and (ageDays(r) >= 0) and (ageDays(r) <= 90))) distinctBy ((r) -> r.url)) orderBy ((r) -> ageDays(r))
// The news signal.
var news = if (not (s.news.ok default false)) notAvailable("news_mentions", failReason(s.news), newsRule)
  // No recent news.
  else if (isEmpty(newsHits)) {signal: "news_mentions", status: "not_detected", strength: 0, evidence: "No dated news about this company in the last 90 days.", source_url: null, as_of: null, rule: newsRule}
  // Recent news.
  else {signal: "news_mentions", status: "detected", strength: 1, evidence: cut((sizeOf(newsHits) as String) ++ " article(s) in 90 days; latest: " ++ ((newsHits[0].title default "") as String)), source_url: newsHits[0].url, as_of: dayOf(newsHits[0]), rule: newsRule}

// 6) headcount_growth: only from a Clay growth figure (the Public API company fields have none today).
var growthRule = "Clay headcount growth % if present: 20%+ = 3, 10%+ = 2, above 0 = 1. Clay's Public API company fields do not include it today."
// The growth figure, if Clay ever sends one.
var growth = if (p.headcount_growth is Number) p.headcount_growth else null
// The growth signal.
var headcount = if (growth == null) notAvailable("headcount_growth", "Clay's Public API company data has no headcount growth figure, so growth is unknown.", growthRule)
  // Growth figure present.
  else {signal: "headcount_growth", status: if (growth > 0) "detected" else "not_detected", strength: if (growth >= 20) 3 else if (growth >= 10) 2 else if (growth > 0) 1 else 0, evidence: cut("Clay headcount growth: " ++ (growth as String) ++ "%"), source_url: p.linkedin_url default null, as_of: null, rule: growthRule}

// All six, in a fixed order.
var all = [funding, hiring, tech, traffic, news, headcount]
// Detected ones, strongest first (ties keep the fixed order).
var detected = (all map ((x, i) -> x ++ {i: i})) filter ((x) -> x.status == "detected") orderBy ((x) -> (-(x.strength) * 10) + x.i)
---
{
  // The six signals.
  signals: all,
  // Short summary.
  summary: {
    // How many are detected.
    detected_count: sizeOf(detected),
    // Sum of all strengths (0-18).
    total_strength: sum(all map ((x) -> x.strength)),
    // Up to 3 strongest detected signal names.
    top_signals: (detected map ((x) -> x.signal)) filter ((n, i) -> i < 3)
  }
}
