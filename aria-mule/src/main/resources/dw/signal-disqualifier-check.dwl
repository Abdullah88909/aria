%dw 2.0
// Check each detected signal for disqualifier keywords and trigger hypothesis matches.
// Produces evidence_against (disqualifier_hit) and matched_triggers items.
// Input: payload = {signals: [...], summary: {...}}
//        vars.seller = {disqualifiers: [...], triggers: [{signal, hypothesis}, ...]}
// Output: {evidence_against: [...], matched_triggers: [...]}
output application/java

// Disqualifier keyword list from seller config.
var disqualifiers = (vars.seller.disqualifiers default []) map ((kw) -> lower((kw default "") as String))
// Trigger hypothesis list from seller config.
var triggers = vars.seller.triggers default []

// Normalize text: lowercase, collapse whitespace.
fun norm(t) = trim(lower(((t default "") as String) replace /\s+/ with " "))

// Combined passage for a signal (evidence + quote, normalized).
fun passage(sig) = norm(((sig.evidence default "") as String) ++ " " ++ ((sig.quote default "") as String))

// Detected signals only.
var detected = (payload.signals default []) filter ((s) -> s.status == "detected")

// --- Disqualifier check ---
// First disqualifier keyword found in passage → disqualifier_hit.
fun disqualifierCheck(sig) = do {
  var p   = passage(sig)
  var hit = (disqualifiers filter ((kw) -> p contains kw))[0]
  ---
  if (hit != null)
    {"type": "disqualifier_hit", signal: (sig.signal default "unknown") as String, detail: "disqualifier keyword: " ++ (hit as String)}
  else null
}

// Per-signal disqualifier items.
var disqItems = detected reduce ((sig, acc = []) ->
  acc ++ ([disqualifierCheck(sig)] filter ((x) -> x != null)))

// --- Trigger hypothesis match ---
// Signals whose type matches a trigger entry → annotated with the business hypothesis.
var matchedTriggers = detected reduce ((sig, acc = []) -> do {
  var sigName = (sig.signal default "") as String
  var hit     = (triggers filter ((t) -> (t.signal default "") == sigName))[0]
  ---
  if (hit != null)
    acc ++ [{"signal": sigName, "hypothesis": (hit.hypothesis default "") as String}]
  else acc
})

---
{evidence_against: disqItems, matched_triggers: matchedTriggers}
