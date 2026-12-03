%dw 2.0
// Strictly check a custom ICP (vars.icpCandidate) before it is used or saved: same layout as icp.json.
// Output: {ok, errors (max 20 plain-English reasons), icp (a clean copy with only known fields)}.
// 0.7.0: optional reason per criterion (why its weight matters, max 300 characters) and optional pain_points (max 10 texts of 200) are allowed and kept; old profiles without them stay valid.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Biggest custom ICP accepted, in characters of JSON.
var maxJsonChars = 20000
// Most criteria allowed.
var maxCriteria = 7
// Most bands or groups per criterion.
var maxBands = 10
// Most keywords or values per group.
var maxWords = 100
// The only criteria ARIA knows how to score, each with its required type and Clay profile field.
var known = {
  funding_stage: {kind: "value_list", field: "funding_stage"},
  // Employee count bands from Clay "size".
  employees: {kind: "employee_bands", field: "size"},
  // Industry keywords.
  industry: {kind: "keyword_groups", field: "industry"},
  // Revenue bands (may fall back to total funding).
  revenue: {kind: "money_bands", field: "annual_revenue"},
  // Total funding bands.
  funding: {kind: "money_bands", field: "total_funding_usd"},
  // HQ country list.
  region: {kind: "value_list", field: "country"},
  // Tech stack keywords (Clay rarely has this).
  tech_stack: {kind: "keyword_groups", field: "technologies"},
  // Company type list (for example "Privately Held", "Public Company").
  company_type: {kind: "value_list", field: "type"}
}
// The candidate ICP.
var x = vars.icpCandidate
// Its size as JSON text (unreadable counts as too big).
var jsonSize = try(() -> sizeOf(write(x, "application/json", {indent: false}))).result default (maxJsonChars + 1)
// True for non-blank text no longer than maxLen.
fun isText(v, maxLen) = (v is String) and (not isEmpty(trim(v as String))) and (sizeOf(v as String) <= maxLen)
// True for a whole number between lo and hi.
fun isInt(v, lo, hi) = (v is Number) and ((v as Number) == floor(v as Number)) and ((v as Number) >= lo) and ((v as Number) <= hi)
// The criteria list, or empty if missing.
var criteria = if ((x is Object) and (x.criteria is Array)) x.criteria else []
// A readable name for criterion number i.
fun cname(c, i) = if ((c is Object) and (c.id is String)) ("criterion '" ++ (c.id as String) ++ "'") else ("criteria[" ++ (i as String) ++ "]")
// Problems with a list of bands (key "bands" or "fallbackBands") for criterion c with weight w.
fun bandErrors(c, i, key, w) = do {
  // The bands list.
  var bands = c[key]
  ---
  if ((not (bands is Array)) or isEmpty(bands) or (sizeOf(bands) > maxBands)) [cname(c, i) ++ ": " ++ key ++ " must be a list of 1 to " ++ (maxBands as String) ++ " bands"]
  else flatten(bands map ((b, j) ->
    if (not (b is Object)) [cname(c, i) ++ ": " ++ key ++ "[" ++ (j as String) ++ "] must be an object"]
    else (if ((b.min is Number) and (b.min >= 0)) [] else [cname(c, i) ++ ": " ++ key ++ "[" ++ (j as String) ++ "].min must be a number 0 or more"])
      ++ (if (isInt(b.points, 0, w)) [] else [cname(c, i) ++ ": " ++ key ++ "[" ++ (j as String) ++ "].points must be a whole number from 0 to its weight (" ++ (w as String) ++ ")"])
      ++ (if ((b.label == null) or isText(b.label, 80)) [] else [cname(c, i) ++ ": " ++ key ++ "[" ++ (j as String) ++ "].label must be text up to 80 characters"])))
}
// Problems with the groups of a keyword or value-list criterion (listKey = "keywords" or "values").
fun groupErrors(c, i, listKey, w) = do {
  // The groups list.
  var groups = c.groups
  ---
  if ((not (groups is Array)) or isEmpty(groups) or (sizeOf(groups) > maxBands)) [cname(c, i) ++ ": groups must be a list of 1 to " ++ (maxBands as String) ++ " groups"]
  else flatten(groups map ((g, j) ->
    if (not (g is Object)) [cname(c, i) ++ ": groups[" ++ (j as String) ++ "] must be an object"]
    else (if (isInt(g.points, 0, w)) [] else [cname(c, i) ++ ": groups[" ++ (j as String) ++ "].points must be a whole number from 0 to its weight (" ++ (w as String) ++ ")"])
      ++ (if ((g[listKey] is Array) and (not isEmpty(g[listKey])) and (sizeOf(g[listKey]) <= maxWords) and isEmpty((g[listKey]) filter ((k) -> not isText(k, 60)))) [] else [cname(c, i) ++ ": groups[" ++ (j as String) ++ "]." ++ listKey ++ " must be a list of 1 to " ++ (maxWords as String) ++ " texts, each up to 60 characters"])
      ++ (if ((g.label == null) or isText(g.label, 80)) [] else [cname(c, i) ++ ": groups[" ++ (j as String) ++ "].label must be text up to 80 characters"])))
}
// All problems with one criterion.
fun critErrors(c, i) = if (not (c is Object)) ["criteria[" ++ (i as String) ++ "] must be an object"]
  // Unknown criterion id.
  else if ((not (c.id is String)) or (known[c.id as String] == null)) [cname(c, i) ++ ": unknown criterion (allowed: " ++ (keysOf(known) map ($ as String) joinBy ", ") ++ ")"]
  // Known criterion: check type, field, weight, label and its bands/groups.
  else do {
    // What this criterion must look like.
    var k = known[c.id as String]
    // Its weight, or 0 if not a whole number.
    var w = if (isInt(c.weight, 0, 100)) c.weight as Number else 0
    ---
    (if (c."type" == k.kind) [] else [cname(c, i) ++ ": type must be '" ++ k.kind ++ "'"])
    ++ (if (c.field == k.field) [] else [cname(c, i) ++ ": field must be '" ++ k.field ++ "'"])
    ++ (if (isInt(c.weight, 0, 100)) [] else [cname(c, i) ++ ": weight must be a whole number from 0 to 100"])
    ++ (if ((c.label == null) or isText(c.label, 80)) [] else [cname(c, i) ++ ": label must be text up to 80 characters"])
    // Optional reason: why this criterion and its weight matter.
    ++ (if ((c.reason == null) or isText(c.reason, 300)) [] else [cname(c, i) ++ ": reason must be text up to 300 characters"])
    ++ (if ((k.kind == "employee_bands") or (k.kind == "money_bands")) bandErrors(c, i, "bands", w) else [])
    ++ (if (k.kind == "keyword_groups") groupErrors(c, i, "keywords", w) else [])
    ++ (if (k.kind == "value_list") groupErrors(c, i, "values", w) else [])
    ++ (if (c.fallbackField == null) [] else if ((c.id == "revenue") and (c.fallbackField == "total_funding_usd")) bandErrors(c, i, "fallbackBands", w) else [cname(c, i) ++ ": fallbackField is only allowed on 'revenue' and must be 'total_funding_usd'"])
  }
// The criterion ids that are text.
var ids = (criteria filter ((c) -> (c is Object) and (c.id is String))) map ((c) -> c.id as String)
// Sum of the whole-number weights.
var weightSum = sum((criteria filter ((c) -> (c is Object) and isInt(c.weight, 0, 100))) map ((c) -> c.weight as Number))
// The tiers list if given.
var tiers = if (x is Object) x.tiers else null
// Problems with the tiers (optional; default A 80 / B 60 / C 40 / D 0).
var tierErrors = if (tiers == null) []
  else if ((not (tiers is Array)) or (sizeOf(tiers) < 2) or (sizeOf(tiers) > 6)) ["tiers must be a list of 2 to 6 tiers"]
  else if (not isEmpty(tiers filter ((t) -> (not (t is Object)) or (not isText(t.tier, 3)) or (not isInt(t.min, 0, 100))))) ["each tier needs a tier name (1-3 characters) and a whole-number min from 0 to 100"]
  else (if (isEmpty((tiers map ((t, j) -> j)) filter ((j) -> (j > 0) and (tiers[j].min >= tiers[j - 1].min)))) [] else ["tier cut-offs must go from highest to lowest (strictly decreasing min)"])
    ++ (if (tiers[-1].min == 0) [] else ["the last tier must have min 0"])
    ++ (if (sizeOf(tiers distinctBy ((t) -> t.tier)) == sizeOf(tiers)) [] else ["tier names must be different"])
// Every problem found, in a fixed order.
fun texts(xs, cap) = xs is Array and sizeOf(xs) <= cap and isEmpty(xs filter ((v) -> not isText(v,200)))
var intent = if (x is Object) x.intent else null
var validIntent = intent == null or ((intent is Object) and isText(intent.buyer,300) and isText(intent.offer,300) and texts(intent.signals,10) and texts(intent.stages,12) and texts(intent.countries,30) and texts(intent.industries,20) and texts(intent.other,10) and (intent.minEmployees == null or isInt(intent.minEmployees,0,100000000)) and (intent.maxEmployees == null or isInt(intent.maxEmployees,0,100000000)) and (intent.minEmployees == null or intent.maxEmployees == null or intent.minEmployees <= intent.maxEmployees))
// Compare the independent reading with the searchable fields; every finding needs a literal seller quote.
var coverage = if (x is Object) x.coverage else null
var ruleFields = ["stages","countries","industries","minEmployees","maxEmployees","other"]
var findings = if (coverage is Object and coverage.fields is Array) coverage.fields else []
fun quoted(v) = isText(v,2000) and ((x.description default "") contains v)
// A backer name alone cannot establish an inferred round. Accept explicit round names and ranges.
fun roundQuote(r) = do {
  var quote = lower(r.quote)
  // Expand only alphabetic Series ranges explicitly named by the seller.
  var ranges = quote scan /\bseries\s+([a-z])\s*(?:[-–—]|to|through)\s*(?:series\s+)?([a-z])\b/
  var letters = (quote scan /\b([a-z])\b/) map $[1]
  fun supported(value) = if (not (value is String)) false else do {
    var stage = lower(trim(value))
    var letter = (stage match /^series\s+([a-z])$/)[1]
    ---
    if (letter == null) ((" " ++ (quote replace /[^a-z0-9]+/ with " ") ++ " ") contains (" " ++ (stage replace /[^a-z0-9]+/ with " ") ++ " "))
    else (quote contains "series") and ((letters contains letter) or !isEmpty(ranges filter ((r) -> r[1] <= letter and letter <= r[2])))
  }
  ---
  isEmpty(r.values filter ((v) -> not supported(v)))
}
fun validFinding(r) = r is Object and (ruleFields contains r.field) and quoted(r.quote) and
  r.values is Array and (not isEmpty(r.values)) and sizeOf(r.values) <= 30 and (r.field != "stages" or roundQuote(r)) and
  (if (["minEmployees","maxEmployees"] contains r.field) sizeOf(r.values) == 1 and isInt(r.values[0],0,100000000)
   else isEmpty(r.values filter ((v) -> not isText(v,200))))
fun normalized(xs) = (((xs map ((v) -> lower(trim(v as String)))) distinctBy $) orderBy $)
fun required(k) = flatten((findings filter ((r) -> r.field == k)) map ((r) -> r.values))
fun configured(k) = if (intent[k] is Array) intent[k] else if (intent[k] == null) [] else [intent[k]]
var reviewErrors = if (coverage == null or (not validIntent) or intent == null) [] else if ((not (coverage is Object)) or (not (coverage.fields is Array)) or sizeOf(findings) > 60 or not isEmpty(findings filter ((r) -> not validFinding(r)))) ["Buyer review needs valid fields and exact quotes from the description."]
  else if (isEmpty(findings) and not quoted(coverage.unrestricted)) ["No mandatory buyer requirement was identified. Specify who qualifies, or explicitly choose all companies."]
  else if ((not isEmpty(findings)) and coverage.unrestricted != null) ["An unrestricted audience cannot also have mandatory criteria."]
  else (ruleFields filter ((k) -> normalized(required(k)) != normalized(configured(k)))) map ((k) -> "Correct intent." ++ k ++ " to match the independently checked buyer requirements: " ++ write(required(k),"application/json",{indent:false}))
var errors = if (not (x is Object)) ["the ICP must be a JSON object like icp.json"]
  else if (jsonSize > maxJsonChars) ["the ICP is too big (" ++ (jsonSize as String) ++ " characters; max " ++ (maxJsonChars as String) ++ ")"]
  else (if (isText(x.name, 60)) [] else ["name must be text up to 60 characters"])
    ++ (if (isText(x.version, 40)) [] else ["version must be text up to 40 characters"])
    ++ (if ((x.data_note == null) or isText(x.data_note, 300)) [] else ["data_note must be text up to 300 characters"])
    ++ (if (x.description == null or isText(x.description, 2000)) [] else ["description must be text up to 2000 characters"])
    // Sender identity is supplied by the seller, not inferred from buyer criteria.
    ++ (if (x.seller_company == null or (isText(x.seller_company, 100) and not (x.seller_company contains "\n") and not (x.seller_company contains "\r"))) [] else ["seller_company must be single-line text up to 100 characters"])
    // Optional pain points: a list of up to 10 short texts.
    ++ (if ((x.pain_points == null) or ((x.pain_points is Array) and (sizeOf(x.pain_points) <= 10) and isEmpty(x.pain_points filter ((pp) -> not isText(pp, 200))))) [] else ["pain_points must be a list of up to 10 texts, each up to 200 characters"])
    ++ (if ((x.criteria is Array) and (not isEmpty(x.criteria)) and (sizeOf(x.criteria) <= maxCriteria)) [] else ["criteria must be a list of 1 to " ++ (maxCriteria as String) ++ " criteria"])
    ++ flatten(criteria map ((c, i) -> critErrors(c, i)))
    ++ (if (sizeOf(ids distinctBy ((d) -> d)) == sizeOf(ids)) [] else ["each criterion id may appear only once"])
    ++ (if (weightSum == 100) [] else ["criterion weights must add up to 100 (they add up to " ++ (weightSum as String) ++ ")"])
    ++ (if (validIntent) [] else ["Invalid buyer requirements. Review the buyer, offer, required criteria and optional signals."])
    ++ reviewErrors
    ++ tierErrors
---
{
  // true only if there are no problems.
  ok: isEmpty(errors),
  // Up to 20 reasons.
  errors: errors filter ((e, i) -> i < 20),
  // A clean copy with only the known fields (null if not ok).
  icp: if (not isEmpty(errors)) null else {
    (coverage: coverage) if (coverage != null),
    (intent: intent) if (intent != null),
    // Display name.
    name: trim(x.name as String),
    // Version text.
    version: trim(x.version as String),
    // Keep the original buyer description for later edits.
    (description: trim(x.description)) if (x.description is String),
    // Preserve the sender company through profile save and reload.
    (seller_company: trim(x.seller_company)) if (x.seller_company is String),
    // Optional note shown with results.
    data_note: x.data_note default "Company data comes from Clay and can be out of date. Missing data scores 0 and is listed in missing_data, never guessed.",
    // Optional pain points (kept only when given).
    (pain_points: x.pain_points map ((pp) -> trim(pp as String))) if (x.pain_points is Array),
    // Tiers, or the default A 80 / B 60 / C 40 / D 0.
    tiers: if (tiers == null) [{tier: "A", min: 80}, {tier: "B", min: 60}, {tier: "C", min: 40}, {tier: "D", min: 0}] else (tiers map ((t) -> {tier: t.tier, min: t.min})),
    // Criteria with only the fields the scorer reads.
    criteria: criteria map ((c) -> {
      // Criterion id.
      id: c.id,
      // Label shown in the breakdown.
      label: c.label default c.id,
      // Clay profile field.
      field: c.field,
      // Rule type.
      "type": c."type",
      // Most points.
      weight: c.weight,
      // Optional reason for this criterion and its weight (kept only when given).
      (reason: trim(c.reason as String)) if (c.reason is String),
      // Bands, when this is a band criterion.
      (bands: c.bands map ((b) -> {min: b.min, points: b.points, label: b.label default ("from " ++ (b.min as String))})) if (c.bands is Array),
      // Funding fallback field (revenue only).
      (fallbackField: c.fallbackField) if (c.fallbackField != null),
      // Funding fallback bands (revenue only).
      (fallbackBands: c.fallbackBands map ((b) -> {min: b.min, points: b.points, label: b.label default ("from " ++ (b.min as String))})) if (c.fallbackBands is Array),
      // Groups, when this is a keyword or value-list criterion.
      (groups: c.groups map ((g) -> {points: g.points, label: g.label default "matched", (keywords: g.keywords) if (g.keywords is Array), (values: g.values) if (g.values is Array)})) if (c.groups is Array)
    })
  }
}
