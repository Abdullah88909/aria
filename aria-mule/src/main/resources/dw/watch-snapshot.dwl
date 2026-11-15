%dw 2.0
// 0.9.0 Monitor: a small snapshot of one account right now, from vars.brief (account-brief.dwl). Stored so the next check can compare.
output application/java
// The brief.
var b = vars.brief default {}
// Signals by name.
fun sig(name) = ((b.signals default []) filter ((s) -> s.signal == name))[0] default {}
---
{
  // Company name when known.
  company: b.company default null,
  // The verdict label and its two parts.
  verdict: b.verdict.label default null,
  fit: b.verdict.fit default null,
  timing: b.verdict.timing default null,
  // Fit score and tier.
  score: b.fit.score default null,
  tier: b.fit.tier default null,
  // Strength (0-3) of the three timing signals we can actually read.
  strengths: {funding: sig("funding").strength default 0, hiring_surge: sig("hiring_surge").strength default 0, news_mentions: sig("news_mentions").strength default 0},
  // The date of the funding evidence, to spot a NEW round.
  funding_as_of: sig("funding").as_of default null,
  // When this snapshot was taken (UTC).
  checked_at: now() as String {format: "yyyy-MM-dd'T'HH:mm:ssXXX"}
}
