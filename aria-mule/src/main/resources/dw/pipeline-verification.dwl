%dw 2.0
// AC-099: stateless verification step — per-claim verdicts for analysis output + research_pack.
// Checks entity match, stale dates (event_date vs pub_date and age_days), and franchise/disqualifier items.
// Input: payload = {analysis: {readings, action, reason, what_would_change}, research_pack: {...}}
// Output: {claim_verdicts: [...], provider: "dataweave", model_used: null}
output application/java

var analysis    = if (payload.analysis   is Object) payload.analysis   else {}
var pack        = if (payload.research_pack is Object) payload.research_pack else {}
var acct        = if (pack.account is Object) pack.account else {}
var acctName    = (acct.name    default "") as String
var acctDomain  = (acct.domain  default "") as String
var sr          = if (pack.signals_result is Object) pack.signals_result else {}
var signals     = if (sr.signals is Array) sr.signals else []
var readings    = if (analysis.readings is Object) analysis.readings else {}
var ea          = if (readings.evidence_against is Array) readings.evidence_against else []

// Normalize for case-insensitive substring matching.
fun norm(t) = trim(lower(((t default "") as String) replace /\s+/ with " "))

// First word of account name ≥ 4 chars (entity anchor).
fun nameWord(n) = do {
  var w = ((trim((n as String)) splitBy " ")[0] default "") as String
  ---
  if (sizeOf(w) >= 4) lower(w) else ""
}

// Domain root before first dot, minimum 4 chars.
fun domainRoot(d) = do {
  var clean = lower((d as String) replace /^https?:\/\/(www\.)?/ with "")
  var seg   = ((clean splitBy ".")[0] default "") as String
  ---
  if (sizeOf(seg) >= 4) seg else ""
}

var nWord  = nameWord(acctName)
var dRoot  = domainRoot(acctDomain)

// Entity match: passage contains account name word or domain root.
fun entityMatch(passage) = do {
  var p = norm(passage)
  var canCheck = (sizeOf(nWord) > 0) or (sizeOf(dRoot) > 0)
  ---
  if (not canCheck)   "unknown"
  else if (isEmpty(p)) "unknown"
  else if ((sizeOf(nWord) > 0 and (p contains nWord)) or (sizeOf(dRoot) > 0 and (p contains dRoot))) true
  else false
}

// Date-based staleness: gap between event_date and pub_date > 180 days (approximate by month diff).
fun monthGap(eventDate, pubDate) = do {
  // Dates are "YYYY-MM" strings. Convert to integer months from year 0.
  fun toMonths(d) = do {
    var parts = (d as String) splitBy "-"
    var y = ((parts[0] default "2000") as Number)
    var m = ((parts[1] default "1")   as Number)
    ---
    (y * 12) + m
  }
  ---
  if ((eventDate == null) or (pubDate == null)) null
  else toMonths(pubDate) - toMonths(eventDate)
}

// Build one claim_verdict per detected signal.
var signalVerdicts = (signals filter ((s) -> s.status == "detected")) map ((sig) -> do {
  var passage   = ((sig.evidence default "") as String) ++ " " ++ ((sig.quote default "") as String)
  var em        = entityMatch(passage)
  var ageDays   = if (sig.age_days is Number) sig.age_days as Number else null
  var eventDate = if (sig.event_date is String) sig.event_date else null
  var pubDate   = if (sig.pub_date   is String) sig.pub_date   else null
  var gap       = monthGap(eventDate, pubDate)

  // Verdict derivation: unsupported if entity mismatch, stale by age, or event predates pub by > 6 months.
  var verdict =
    if (em == false)                               "unsupported"
    else if ((ageDays != null) and (ageDays > 180)) "unsupported"
    else if ((gap != null) and (gap > 6))           "unsupported"
    else if (em == "unknown")                       "unverifiable"
    else "supported"

  var unsupportedReason =
    if (em == false)                                "entity name not found in passage"
    else if ((ageDays != null) and (ageDays > 180)) "age_days " ++ (ageDays as String) ++ " > 180"
    else if ((gap != null) and (gap > 6))           "event_date " ++ (eventDate as String) ++ " predates pub_date " ++ (pubDate as String) ++ " by more than 6 months"
    else null
  ---
  {
    claim_type:   "signal",
    signal:       (sig.signal default "unknown") as String,
    passage:      trim(passage),
    entity_match: em,
    event_date:   eventDate,
    pub_date:     pubDate,
    age_days:     ageDays,
    verdict:      verdict,
    reason:       unsupportedReason
  }
})

// Carry evidence_against items as claim_verdicts too (franchise, disqualifier, entity_ambiguity).
var eaVerdicts = ea map ((item) -> {
  claim_type:   "evidence_against",
  signal:       (item.signal  default null),
  passage:      null,
  entity_match: null,
  event_date:   null,
  pub_date:     null,
  age_days:     null,
  verdict:      "unsupported",
  reason:       (item.detail  default item."type" default "evidence_against")
})

---
{
  claim_verdicts: signalVerdicts ++ eaVerdicts,
  provider:       "dataweave",
  model_used:     null
}
