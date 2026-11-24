%dw 2.0
// AC-113: plan the 6 Tavily searches for one account's buying signals (1 basic credit each).
// Input: vars.account (shared account context) and vars.lookupDomain.
output application/java
// Today as a date (YYYY-MM-DD).
var today = now() as Date
// The company name from Clay when found with no name warning, else the domain itself; cut to 80 characters.
var rawName = if ((vars.account.profile.found default false) and (vars.account.profile.match_warning == null) and (vars.account.profile.name is String)) vars.account.profile.name as String else vars.lookupDomain as String
// The name used in the searches.
var name = if (sizeOf(rawName) > 80) rawName[0 to 79] else rawName
---
{
  // Name used in the searches.
  company: name,
  // News in the last 90 days (news_mentions).
  news: {query: name ++ " " ++ (vars.lookupDomain as String) ++ " news", topic: "news", start_date: (today - |P90D|) as String {format: "yyyy-MM-dd"}},
  // Funding news in the last 365 days (funding).
  funding: {query: name ++ " funding round raises valuation investment", topic: "news", start_date: (today - |P365D|) as String {format: "yyyy-MM-dd"}},
  // Hiring pages and news in the last 90 days (hiring_surge); pages with no date are kept by Tavily.
  hiring: {query: name ++ " hiring jobs careers open roles", start_date: (today - |P90D|) as String {format: "yyyy-MM-dd"}},
  // Enterprise software mentions (tech_gaps), aimed at the company's own pages, job posts and vendor customer stories; no date limit.
  tech: {query: name ++ " " ++ (vars.lookupDomain as String) ++ " customer story jobs Salesforce SAP Oracle Workday ServiceNow NetSuite"},
  // AC-113: careers page search — site-scoped to find open roles directly on the company's domain.
  careers: {query: "site:" ++ (vars.lookupDomain as String) ++ " careers OR jobs OR \"open roles\""},
  // AC-113: leadership change search — no date filter per assumption 2.
  leadership: {query: name ++ " new VP OR Director OR Head hired appoints joins"}
}
