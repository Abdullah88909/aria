%dw 2.0
// 0.8.0 Sync: what ARIA writes to Salesforce, using STANDARD fields only (no org setup beyond a Connected App).
// - Match: an existing Account whose Website is this exact domain (Salesforce returned up to 10 LIKE matches; we keep exact ones).
// - Account: new -> Name, Website, Rating, Description (ARIA summary). Existing -> Rating only (we never overwrite a rep's Name or Description).
// - Task: always, on the Account: the verdict, evidence, and the approved email if there is one.
// Input: vars.crmMatches (query result), vars.brief, vars.crmRequest, vars.outreachEvidence? (optional).
output application/java
// Tidy a website to a bare domain for comparing.
fun tidy(s) = ((lower(trim((s default "") as String)) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with ""
// Cut text to at most n characters (safe when it is already shorter).
fun cut(s, n) = if (sizeOf(s) > n) s[0 to n - 1] else s
// The domain.
var d = vars.crmRequest.domain
// The brief.
var b = vars.brief default {}
// Existing Accounts with exactly this website.
var exact = (vars.crmMatches default []) filter ((a) -> tidy(a.Website) == d)
// The one we update (the first exact match), or null.
var existing = exact[0] default null
// Salesforce's standard Rating picklist from the verdict: good or great fit + hot timing = Hot; good/great fit or hot timing = Warm; else Cold.
var rating = if (((b.verdict.fit == "strong") or (b.verdict.fit == "mid")) and (b.verdict.timing == "hot")) "Hot"
  else if ((b.verdict.fit == "strong") or (b.verdict.fit == "mid") or (b.verdict.timing == "hot")) "Warm"
  else "Cold"
// Salesforce expects a Date value for Task.ActivityDate, not a formatted string.
var today = now() as Date
// Readable date used in the Task description.
var todayText = today as String {format: "yyyy-MM-dd"}
// The detected signals, one line each with the source.
var sigLines = ((b.signals default []) filter ((s) -> s.status == "detected")) map ((s) -> "- " ++ (s.signal as String) ++ " (strength " ++ ((s.strength default 0) as String) ++ "): " ++ ((s.evidence default "") as String) ++ (if (s.source_url != null) (" [" ++ (s.source_url as String) ++ "]") else ""))
// The fit breakdown, one line each.
var fitLines = (b.fit.breakdown default []) map ((r) -> "- " ++ ((r.label default r.criterion) as String) ++ ": " ++ ((r.points default 0) as String) ++ "/" ++ ((r.max default 0) as String) ++ (if (r.value != null) (" (" ++ write(r.value, "text/plain") ++ ")") else " (no data)"))
// The ARIA summary text.
var summary = "ARIA verdict (" ++ todayText ++ "): " ++ ((b.verdict.label default "unknown") as String)
  ++ "\nFit: " ++ ((b.fit.score default "n/a") as String) ++ "/100, tier " ++ ((b.fit.tier default "n/a") as String) ++ " (profile: " ++ ((b.fit.icp_name default "default") as String) ++ ")"
  ++ "\n" ++ (fitLines joinBy "\n")
  ++ "\nTiming: " ++ ((b.verdict.timing default "unknown") as String)
  ++ (if (isEmpty(sigLines)) "\n- No buying signals detected (unknown is not negative)." else ("\n" ++ (sigLines joinBy "\n")))
  ++ "\nScores are deterministic (MuleSoft DataWeave); evidence comes from dated web sources."
// The approved email, if any.
var o = vars.crmRequest.outreach
---
{
  // Update or create.
  accountAction: if (existing != null) "update" else "create",
  // The Account record.
  account: if (existing != null) {Id: existing.Id, Rating: rating}
    else {Name: (b.company default d) as String, Website: d, Rating: rating, Description: summary},
  // Existing Account id (null when creating).
  existingId: existing.Id default null,
  // How many Accounts already had this exact website.
  duplicates: sizeOf(exact),
  // The Task (WhatId is filled in after the Account is saved).
  task: {
    Subject: cut("ARIA: " ++ ((b.verdict.label default "account review") as String) ++ " - " ++ ((b.company default d) as String), 255),
    Description: cut(summary ++ (if (o != null) ("\n\nARIA EMAIL DRAFT\nSubject: " ++ (o.subject as String) ++ "\n\n" ++ (o.body as String)) else ""), 32000),
    Status: "Not Started",
    Priority: if (b.verdict.timing == "hot") "High" else "Normal",
    ActivityDate: today
  },
  // For the response.
  rating: rating
}
