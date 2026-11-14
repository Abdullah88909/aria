%dw 2.0
// Weight safety net for AI drafts (0.7.3). Runs before icp-validate.dwl, only in the propose flow.
// If every criterion weight is a number 0 or more and they add up to 80-120 (but not 100),
// scale them to whole numbers that add up to exactly 100 (largest-remainder rounding).
// Band and group points are scaled by the same amount and kept between 0 and the new weight.
// Anything else (negative, missing, sum below 80 or above 120) is left alone so the validator rejects it.
// Output: {candidate (the draft, maybe rescaled), normalized (true/false), originalSum (number or null)}.
output application/java
// The AI's draft, as read by icp-propose-read.dwl.
var x = vars.icpCandidate
// The criteria list, or empty if missing.
var crit = if ((x is Object) and (x.criteria is Array)) x.criteria else []
// True when every criterion is an object with a weight that is a number 0 or more.
var allOk = (not isEmpty(crit)) and isEmpty(crit filter ((c) -> (not (c is Object)) or (not (c.weight is Number)) or ((c.weight as Number) < 0)))
// The weights as numbers (only used when allOk).
var ws = if (allOk) (crit map ((c) -> c.weight as Number)) else []
// Their total.
var total = if (allOk) sum(ws) else 0
// Rescale only when the total is close to 100 but not 100.
var doIt = allOk and (total >= 80) and (total <= 120) and (total != 100)
// Each weight's exact share of 100.
var quotas = if (doIt) (ws map ((w) -> w * 100 / total)) else []
// The share rounded down.
var floors = quotas map ((q) -> floor(q))
// The part that was cut off by rounding down.
var rests = quotas map ((q, i) -> q - floors[i])
// How many whole points are still missing to reach 100.
var missing = 100 - (if (isEmpty(floors)) 0 else sum(floors))
// How many weights come before weight i in line for an extra point (bigger remainder first, then list order).
fun ahead(i) = sizeOf((rests map ((r, k) -> {r: r, k: k})) filter ((o) -> (o.r > rests[i]) or ((o.r == rests[i]) and (o.k < i))))
// The new whole-number weights: rounded down, plus 1 for the biggest remainders.
var newWs = floors map ((f, i) -> f + (if (ahead(i) < missing) 1 else 0))
// Scale one points value from old weight ow to new weight nw (kept 0..nw); odd values are left for the validator.
fun pts(p, ow, nw) = if (not (p is Number)) p else if (ow == 0) p else max([0, min([nw, round((p as Number) * nw / ow)])])
// Scale the points in a list of bands or groups.
fun scaleList(items, ow, nw) = if (not (items is Array)) items else (items map ((b) -> if ((b is Object) and (b.points != null)) (b - "points") ++ {points: pts(b.points, ow, nw)} else b))
// One criterion with its new weight and scaled points.
fun rescale(c, i) = do {
  // The old weight.
  var ow = ws[i]
  // The new weight.
  var nw = newWs[i]
  ---
  // Copy the criterion, then put back weight, bands, fallbackBands and groups.
  (c - "weight" - "bands" - "fallbackBands" - "groups") ++ {weight: nw}
    // Bands (employee and money criteria).
    ++ (if (c.bands != null) {bands: scaleList(c.bands, ow, nw)} else {})
    // Funding fallback bands (revenue only).
    ++ (if (c.fallbackBands != null) {fallbackBands: scaleList(c.fallbackBands, ow, nw)} else {})
    // Groups (keyword and value-list criteria).
    ++ (if (c.groups != null) {groups: scaleList(c.groups, ow, nw)} else {})
}
---
{
  // The draft: rescaled when doIt, otherwise exactly as it came in.
  candidate: if (doIt) ((x - "criteria") ++ {criteria: crit map ((c, i) -> rescale(c, i))}) else x,
  // True only when the weights were rescaled.
  normalized: doIt,
  // The model's original weight total (null when the weights were not all numbers 0 or more).
  originalSum: if (allOk) total else null
}
