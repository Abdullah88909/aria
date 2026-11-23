%dw 2.0
// AC-106: infer the most likely buyer role from the matched trigger hypothesis.
// No HTTP calls, no Salesforce reads — deterministic mapping from seller trigger config only.
// Input: payload = {matched_triggers: [{signal, hypothesis}, ...], account: {name, ...}, icp_result: {...}}
// Output: {buyer_role: String | Null, trigger_hypothesis: String | Null, confidence: "inferred" | "unknown"}
output application/java

var triggers = if (payload.matched_triggers is Array) payload.matched_triggers else []

// Role mapping: check hypothesis text for keywords, return the most specific matching role.
// Note: DW treats "-" as an operator in string literals within `contains`, so hyphenated terms
// are expressed with concatenation (e.g. "e" ++ "-" ++ "commerce") to avoid parse errors.
fun roleFor(hypothesis: String) = do {
  var h = lower(hypothesis as String)
  ---
  if ((h contains "new location") or (h contains "inventory spread") or (h contains "multi-site"))
    "Head of Operations"
  else if ((h contains "distribution") or (h contains "supply chain") or (h contains "warehouse"))
    "VP of Supply Chain"
  else if ((h contains "hiring") or (h contains "capacity expansion") or (h contains "headcount"))
    "Chief Operating Officer"
  else if ((h contains "ecommerce") or (h contains "online channel"))
    "VP of Digital"
  else if ((h contains "acquisition") or (h contains "private equity"))
    "CFO"
  else
    null
}

// Use the first matched trigger that resolves to a known role.
var firstMapped = (triggers map ((t) -> {
  hypothesis: (t.hypothesis default "") as String,
  role:       roleFor((t.hypothesis default "") as String)
})) filter ((m) -> m.role != null)

var best = firstMapped[0]

---
if (best != null) {
  buyer_role:         best.role,
  trigger_hypothesis: best.hypothesis,
  confidence:         "inferred"
} else {
  buyer_role:         null,
  trigger_hypothesis: if (not isEmpty(triggers)) (triggers[0].hypothesis default null) else null,
  confidence:         "unknown"
}
