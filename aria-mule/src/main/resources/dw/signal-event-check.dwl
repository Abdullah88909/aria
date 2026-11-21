%dw 2.0
// Inspect each detected signal for entity, franchise, location, stale, and syndication issues.
// Produces evidence_against items that feed decision-readings.dwl and decision-action.dwl.
// Input: payload = {signals: [...], summary: {...}}  (output shape of signals-ai-merge.dwl)
//        vars.account = {domain, name, country}
// Output: {evidence_against: [...]}
// Note: checks run on signal.evidence + signal.quote (the passage text the caller supplies).
//       In production integration the caller is responsible for populating evidence with the
//       full Tavily title+snippet. Wiring into signals.xml is a later step.
output application/java

// Account context.
var acctDomain  = (vars.account.domain  default "") as String
var acctName    = (vars.account.name    default "") as String
var acctCountry = (vars.account.country default "") as String

// Normalize text: lowercase, collapse whitespace.
fun norm(t) = trim(lower(((t default "") as String) replace /\s+/ with " "))

// Domain root: first segment before "." or "-", minimum 4 chars.
fun domainRoot(d) = do {
  var clean = lower((d as String) replace /^https?:\/\/(www\.)?/ with "")
  var seg   = ((clean splitBy ".")[0] default "") as String
  var sub   = ((seg   splitBy "-")[0] default "") as String
  ---
  if (sizeOf(sub) >= 4) sub else if (sizeOf(seg) >= 4) seg else ""
}

// First word of Clay name, minimum 4 chars.
fun nameWord(n) = do {
  var w = ((trim((n default "") as String) splitBy " ")[0] default "") as String
  ---
  if (sizeOf(w) >= 4) w else ""
}

// Pre-computed account identifiers.
var dRoot = domainRoot(acctDomain)
var nWord = nameWord(acctName)

// Franchise keywords (checked in title+snippet only, not source_url).
var franchiseKws = ["franchise", "franchisee", "franchise agreement", "franchise operator", "franchise location", "franchised"]
// Repost keywords that indicate the event predates the article.
var repostKws = ["originally published", "first reported", "re-released", "republished", "as of 20"]
// Stop words stripped for overlap comparison.
var stopWords = ["the", "a", "an", "in", "of", "and", "or", "to", "for", "is", "are", "was", "were", "has", "have", "at", "by", "with", "its", "their", "this", "that"]

// Country conflict pairs: account country -> terms that suggest a different home country.
var countryConflicts = {
  "United States":  ["united kingdom", "british", "uk-based", "england", "scotland", "wales", "eu-based"],
  "United Kingdom": ["united states", "american", "us-based"]
}

// Detected signals only.
var detected = (payload.signals default []) filter ((s) -> s.status == "detected")

// Combined passage for a signal (evidence + quote, normalized).
fun passage(sig) = norm(((sig.evidence default "") as String) ++ " " ++ ((sig.quote default "") as String))

// Content words: stop words stripped, length > 2.
fun contentWords(t) = (norm(t) splitBy " ") filter ((w) -> (sizeOf(w as String) > 2) and not (stopWords contains w))

// Dice-coefficient word overlap as a percentage (0-100).
fun overlapPct(a, b) = do {
  var wa = contentWords(a)
  var wb = contentWords(b)
  var shared = wa filter ((w) -> wb contains w)
  var total = sizeOf(wa) + sizeOf(wb)
  ---
  if (total == 0) 0 else (sizeOf(shared) * 200) / total
}

// --- Per-signal checks ---

// Entity: passage must contain domain root or name word.
fun entityCheck(sig) = do {
  var p = passage(sig)
  var canCheck = (sizeOf(dRoot) > 0) or (sizeOf(nWord) > 0)
  var hasDomain = (sizeOf(dRoot) > 0) and (p contains dRoot)
  var hasName   = (sizeOf(nWord) > 0) and (p contains nWord)
  ---
  if (canCheck and (not isEmpty(p)) and (not hasDomain) and (not hasName))
    {"type": "entity_ambiguity", signal: (sig.signal default "unknown") as String, detail: "entity name not found in passage"}
  else null
}

// Franchise: passage contains a franchise keyword.
fun franchiseCheck(sig) = do {
  var p = passage(sig)
  var hit = (franchiseKws filter ((kw) -> p contains lower(kw)))[0]
  ---
  if (hit != null)
    {"type": "franchise_authority", signal: (sig.signal default "unknown") as String, detail: "franchise keyword: " ++ (hit as String)}
  else null
}

// Location mismatch: passage names a conflicting home country without mentioning the account's country.
fun locationCheck(sig) = do {
  var p        = passage(sig)
  var conflicts = countryConflicts[acctCountry] default []
  var hitConflict = (conflicts filter ((c) -> p contains c))[0]
  var acctInPassage = (not isEmpty(acctCountry)) and (p contains lower(acctCountry))
  ---
  if ((not isEmpty(acctCountry)) and (hitConflict != null) and (not acctInPassage))
    {"type": "entity_ambiguity", signal: (sig.signal default "unknown") as String, detail: "location mismatch: passage suggests conflicting country"}
  else null
}

// Stale: publication too old, repost keyword, or undated news/event/funding.
fun staleCheck(sig) = do {
  var p        = passage(sig)
  var age      = sig.age_days
  var sigName  = (sig.signal default "") as String
  var isHiring = sigName == "hiring_surge"
  var isJobBoard = ((sig.pageKind default "") as String) == "job posting"
  var repostHit  = (repostKws filter ((kw) -> p contains lower(kw)))[0]
  var isNewsType = not isHiring
  var detail =
    if (isHiring and isJobBoard) null
    else if ((age != null) and ((age as Number) > 180)) "age_days " ++ (age as String) ++ " > 180"
    else if (isNewsType and (age == null)) "undated — cannot confirm timing"
    else if (repostHit != null) "repost keyword: " ++ (repostHit as String)
    else null
  ---
  if (detail != null)
    {"type": "stale_signal", signal: sigName, detail: detail}
  else null
}

// Per-signal items (entity + franchise + location + stale for each detected signal).
var perSigItems = detected reduce ((sig, acc = []) ->
  acc ++ ([entityCheck(sig), franchiseCheck(sig), locationCheck(sig), staleCheck(sig)] filter ((x) -> x != null)))

// --- Syndication check ---
// Compare each signal against all earlier ones; flag if title overlap > 70%.
var syndItems = (detected map ((sig, idx) -> do {
  var p       = passage(sig)
  var earlier = detected filter ((s, i) -> i < idx)
  var isDup   = not isEmpty(earlier filter ((prev) -> (overlapPct(p, passage(prev)) > 70)))
  ---
  if (isDup)
    {"type": "syndicated_copy", signal: (sig.signal default "unknown") as String, detail: "duplicate title: overlap > 70%"}
  else null
})) filter ((x) -> x != null)

---
{evidence_against: perSigItems ++ syndItems}
