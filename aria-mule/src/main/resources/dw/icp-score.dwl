%dw 2.0
// Score one company profile against the ICP, using approved points and optional evidence-checked qualitative judgments.
// Input: payload = the company profile (from clay-company-response.dwl); vars.icp = the ICP settings (from icp.json).
// Output: {score 0-100, tier A-D, breakdown, missing_data, icp_version, icp_name}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The ICP settings, or an empty object if they are missing.
var icp = if (vars.icp is Object) vars.icp else {}
// The list of criteria, keeping only real objects.
var criteria = (if (icp.criteria is Array) icp.criteria else []) filter ((c) -> c is Object)
// The profile, or an empty object.
var profile = if (payload is Object) payload else {}
// True if a value is really there (not null, not blank text, not an empty list).
fun present(v) = (v != null) and not ((v is String) and isEmpty(trim(v as String))) and not ((v is Array) and isEmpty(v))
// A value as lower-case text: lists are joined with commas; numbers become text.
fun asText(v) = lower(if (v is Array) (v map ((x) -> (x default "") as String)) joinBy ", " else (try(() -> v as String).result default ""))
// Whole-number multiplier for a money letter: K thousand, M million, B billion, T trillion.
fun times(letter) = if (letter == "K") 1000 else if (letter == "M") 1000000 else if (letter == "B") 1000000000 else if (letter == "T") 1000000000000 else 1
// Read a money value: a number stays; text like "1B-10B", "$1B+", "10M-50M" gives its lower end; "<1M" gives just under; else null.
fun money(v) = if (v is Number) v
  // Text: tidy it, then read the first number and its letter.
  else if (v is String) do {
    // Upper-case, without $, commas, spaces or "USD".
    var t = (upper(v as String) replace /USD/ with "") replace /[\$,\s]/ with ""
    // Groups: 1 = optional "<", 2 = the number, 3 = optional K/M/B/T.
    var g = t match /^(<)?([0-9]+(?:\.[0-9]+)?)([KMBT]?).*$/
    ---
    // No number found: unreadable.
    if (isEmpty(g)) null
    // "<" means below that amount, so take one less.
    else ((g[2] as Number) * times(g[3] default "")) - (if (g[1] == "<") 1 else 0)
  }
  // Anything else: unreadable.
  else null
// Read an employee count: a number stays; text like "5,001-10,000 employees" or "10,001+" gives its lower end; else null.
fun employees(v) = if (v is Number) v
  // Text: drop commas, then read the first number.
  else if (v is String) do { var g = ((v as String) replace /,/ with "") match /^\s*([0-9]+).*$/ --- if (isEmpty(g)) null else g[1] as Number }
  // Anything else: unreadable.
  else null
// Pick the band for a number: the band with the highest "min" that the number reaches; null if none.
fun bandFor(n, bands) = ((((if (bands is Array) bands else []) filter ((b) -> (b is Object) and (b.min is Number) and (n >= b.min))) orderBy ((b) -> -(b.min)))[0]) default null
// Points from a band, never more than the criterion's weight and never below 0.
fun pts(b, weight) = if (b == null) 0 else max([0, min([((b.points default 0) as Number), weight])])
// Score one criterion and say why: {criterion, label, value, points, max, reason, missing}.
fun scoreOne(c) = do {
  // This criterion's weight (its maximum points).
  var weight = if (c.weight is Number) c.weight else 0
  // The profile value this criterion reads.
  var raw = profile[(c.field default "") as String]
  // The fallback value (only revenue uses one: total funding).
  var fallbackRaw = if (c.fallbackField is String) profile[c.fallbackField as String] else null
  // Common start of every breakdown row.
  var judgment = ((vars.sellerJudgments default []) filter ((j) -> j.criterion == c.id))[0]
  var base = {criterion: c.id default "unknown", label: c.label default c.id, max: weight,
    (source: if (c.field == "funding_stage" or (vars.stageRecord.verified_domain == profile.domain and vars.stageRecord.facts[c.field] != null)) "Apollo" else vars.discoverConfig.provider) if (vars.discoverConfig.provider != null and present(raw))}
  ---
  // 0.7.6: a criterion with weight 0 cannot give points, so it is shown as "not weighted", never as missing data.
  if (weight <= 0) base ++ {value: raw, points: 0, reason: "Not weighted in this profile (0 points possible).", missing: false}
  // Money criterion with no main value but a fallback value: score the fallback with its own bands.
  else if ((c."type" == "money_bands") and (not present(raw)) and present(fallbackRaw) and (money(fallbackRaw) != null)) do {
    // The band reached by the fallback amount.
    var b = bandFor(money(fallbackRaw), c.fallbackBands)
    ---
    base ++ {value: fallbackRaw, points: pts(b, weight), reason: ((b.label default "no band matched") as String) ++ " (from " ++ (c.fallbackField as String) ++ ")", missing: false}
  }
  // No value at all: 0 points and listed as missing (never guessed).
  else if (not present(raw)) base ++ {value: null, points: 0, reason: "No data from Clay for " ++ ((c.field default "?") as String) ++ ".", missing: true}
  // Employee bands.
  else if (c."type" == "employee_bands") do {
    // Lower end of the employee range.
    var n = employees(raw)
    // Matching band.
    var b = if (n == null) null else bandFor(n, c.bands)
    ---
    if (n == null) base ++ {value: raw, points: 0, reason: "Could not read an employee count from this value.", missing: true}
    else base ++ {value: raw, points: pts(b, weight), reason: ((b.label default "no band matched") as String) ++ " (counted from " ++ (n as String) ++ ")", missing: false}
  }
  // Money bands (revenue).
  else if (c."type" == "money_bands") do {
    // Lower end of the amount.
    var n = money(raw)
    // Matching band.
    var b = if (n == null) null else bandFor(n, c.bands)
    ---
    if (n == null) base ++ {value: raw, points: 0, reason: "Could not read an amount from this value.", missing: true}
    else base ++ {value: raw, points: pts(b, weight), reason: (b.label default "no band matched") as String, missing: false}
  }
  // Keyword groups: the first group (in file order) with a keyword inside the text wins.
  else if (c."type" == "keyword_groups" and judgment != null) base ++ {value:raw,points:pts(judgment,weight),reason:judgment.reason,quote:judgment.quote,missing:false}
  else if (c."type" == "keyword_groups") do {
    // The value as lower-case text.
    var t = asText(raw)
    // First matching group, or null.
    var g = ((((c.groups default []) filter ((x) -> x is Object)) filter ((x) -> not isEmpty(((x.keywords default []) filter ((k) -> k is String)) filter ((k) -> t contains lower(k)))))[0]) default null
    ---
    if (g == null) base ++ {value: raw, points: 0, reason: "No ICP keyword matched.", missing: false}
    else base ++ {value: raw, points: pts(g, weight), reason: (g.label default "matched") as String, missing: false}
  }
  // Value list: the whole value must equal one of the listed values (so "us" never matches "russia").
  else if (c."type" == "value_list") do {
    // The value as trimmed lower-case text.
    var t = trim(asText(raw))
    // 0.9.3: for company type, plain words a profile may use are read as Clay's label ("university" -> "educational").
    fun typeWord(k) = if (c.field != "type") k else if (["college", "colleges", "university", "universities", "school", "schools", "educational institution", "education"] contains k) "educational" else if (["non-profit", "non profit", "nonprofit organization"] contains k) "nonprofit" else if (["public", "publicly traded"] contains k) "public company" else if (["private"] contains k) "privately held" else k
    // First group that lists this exact value, or null.
    var g = ((((c.groups default []) filter ((x) -> x is Object)) filter ((x) -> ((x.values default []) map ((k) -> typeWord(lower((k default "") as String)))) contains typeWord(t)))[0]) default null
    ---
    if (g == null) base ++ {value: raw, points: 0, reason: "Not in the ICP list.", missing: false}
    else base ++ {value: raw, points: pts(g, weight), reason: (g.label default "matched") as String, missing: false}
  }
  // Unknown criterion type in the settings: 0 points, flagged.
  else base ++ {value: raw, points: 0, reason: "Unknown criterion type in icp.json.", missing: false}
}
// Score every criterion.
var rows = criteria map ((c) -> scoreOne(c))
// Total of all weights (100 in the default ICP).
var totalWeight = sum(criteria map ((c) -> if (c.weight is Number) c.weight else 0))
// Points earned.
var earned = sum(rows map ((r) -> r.points))
// 0.7.6: weight of the criteria that had usable data (missing ones count as unknown, not as a real 0).
var knownWeight = sum(criteria map ((c, i) -> if ((c.weight is Number) and not rows[i].missing) c.weight else 0))
// Score out of 100 as a whole number (exact when the weights add up to 100).
var score = if (totalWeight > 0) round(earned * 100 / totalWeight) else 0
// Tier cut-offs from the settings, highest first; default A 80, B 60, C 40, D 0.
var tiers = (if (icp.tiers is Array) icp.tiers else [{tier: "A", min: 80}, {tier: "B", min: 60}, {tier: "C", min: 40}, {tier: "D", min: 0}]) orderBy ((t) -> -(t.min default 0))
---
{
  // Whole-number score from 0 to 100.
  score: score,
  // Letter tier: the first cut-off the score reaches.
  tier: ((tiers filter ((t) -> score >= (t.min default 0)))[0].tier) default "D",
  // One row per criterion, without the internal "missing" flag.
  breakdown: rows map ((r) -> r - "missing"),
  // 0.7.6: how much of the score had real data, 0-100 (100 = nothing unknown); low coverage means the score is a floor, not a verdict.
  data_coverage: if (totalWeight > 0) round(knownWeight * 100 / totalWeight) else 0,
  // Criteria with no usable data (scored 0, never guessed).
  missing_data: (rows filter ((r) -> r.missing)) map ((r) -> r.criterion),
  // Which ICP version produced this score.
  icp_version: icp.version default null,
  // The ICP's name.
  icp_name: icp.name default null
}
