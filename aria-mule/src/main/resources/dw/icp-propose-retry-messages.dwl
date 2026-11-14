%dw 2.0
// Add the retry turn: the AI's first draft, then a user message listing what was wrong (max 20 reasons).
// A real Mule list.
output application/java
// What was wrong: the parse error, or the validator's reasons.
var problems = if (vars.proposeRead.parseError != null) [vars.proposeRead.parseError] else (vars.icpCheck.errors default ["unknown problem"])
// The AI's first text (cut to 8000 characters so the retry stays small).
var firstText = do { var t = (vars.reply.text default "") as String --- if (sizeOf(t) > 8000) t[0 to 7999] else if (isEmpty(t)) "(empty)" else t }
---
(vars.proposeMessages default []) ++ [
  // The AI's first answer, as the assistant turn.
  {role: "assistant", content: firstText},
  // What to fix, as the next user turn.
  {role: "user", content: "That draft is not valid. Fix these problems and return the whole corrected JSON object only:\n- " ++ (problems joinBy "\n- ")}
]
