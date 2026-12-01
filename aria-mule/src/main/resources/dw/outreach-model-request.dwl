%dw 2.0
// 0.8.0 Engage: the gateway body (Anthropic Messages format) asking the AI for ONE grounded cold email as JSON.
// The AI only writes words. Mule gives it numbered evidence and later rejects anything that is not backed by it (outreach-check.dwl).
// On the second try (vars.outreachCheck set), the reasons the first draft failed are added, so the AI can fix them.
output application/json
// Settings (model routing).
var cfg = vars.outreachConfig default {}
// The request.
var r = vars.outreachRequest
// The brief.
var b = vars.brief default {}
// Evidence for the prompt: id, kind and text only (URLs stay with Mule).
var ev = (vars.outreachEvidence default []) map ((e) -> {id: e.id, kind: e.kind, text: e.text})
// Tone guidance.
var toneText = if (r.tone == "warm") "warm and human" else if (r.tone == "direct") "direct and confident" else "concise and plain"
// The previous failed draft's problems, if this is the retry.
var retry = vars.outreachCheck
// The exact JSON layout we want back.
var layout = {
  subject: "short subject line",
  body: "Hi {{first_name}},\n\n...email text...\n\n{{sender_name}}",
  claims: [{text: "one statement the email makes about the prospect", evidence: ["S1"]}],
  roles_to_target: [{role: "VP of Revenue Operations", why: "why this role feels the pain", evidence: ["P1"]}]
}
---
{
  // Model for this task (ai.outreach.model).
  model: (cfg.model default p('ai.model')) as String,
  // Output cap.
  max_tokens: (cfg.maxTokens default 1500) as Number,
  // Reasoning off unless configured on.
  (thinking: {"type": "disabled"}) if (cfg.reasoningOff default true),
  // A little variety, still format-following.
  temperature: 0.4,
  // One complete answer.
  stream: false,
  // The rules.
  system: "You write one B2B cold email for a seller. Return ONE JSON object only, no prose, no code fences, starting with { and ending with }. Layout: " ++ write(layout, "application/json", {indent: false})
    ++ " Rules: (1) Every statement about the prospect company must come from the numbered EVIDENCE and be listed in claims with its evidence ids. Never invent facts, numbers, names, dates or quotes."
    ++ " (2) Use only numbers that appear in the evidence or the seller description. (3) Use an S item as an opening only when it has a source and date and its actual event directly relates to this seller and recipient. A general vacancy or mention alone does not establish need for the offer. If there are none, open with the pain point instead. Do not pretend there is news."
    ++ " (4) P items are hypotheses about companies like this one: phrase them as questions or common challenges, never as facts about this company. (5) Body: 60-140 words, " ++ toneText ++ ", one clear low-pressure ask (for example a short call). No buzzwords, no exclamation marks."
    ++ " (6) Only these placeholders are allowed: {{first_name}} and {{sender_name}}. No [brackets]. (7) roles_to_target: 2 or 3 job roles who most likely own the pain, each with evidence ids."
    ++ " (9) The email is to ONE person in the PERSONA role: speak to what that role is responsible for. In one plain sentence say what the SELLER offers and why it matters to that role, using only the SELLER text (never invent features, customers or results)."
    ++ " (8) Write like a thoughtful person who read the news, not like a tool: never mention signals, evidence, data, scores, research, 'mentions' or how you found anything, and never use the words hiring surge, signal or tech stack.",
  // The task with the evidence.
  messages: [{
    role: "user",
    content: "PROSPECT: " ++ ((b.company default r.domain) as String) ++ " (" ++ (r.domain as String) ++ ")"
      ++ "\nVERDICT: " ++ ((b.verdict.label default "unknown") as String) ++ " (fit " ++ ((b.verdict.fit default "unknown") as String) ++ ", timing " ++ ((b.verdict.timing default "unknown") as String) ++ ")"
      ++ "\nSELLER: " ++ ((r.seller default ("A company whose ideal customers match the profile \"" ++ ((vars.icp.name default "ICP") as String) ++ "\".")) as String)
      ++ "\nPERSONA TO WRITE TO: " ++ ((r.persona default "the role most likely to own the first pain point") as String)
      ++ "\nEVIDENCE: " ++ write(ev, "application/json", {indent: false})
      ++ (if (retry != null) ("\nYOUR PREVIOUS DRAFT WAS REJECTED. Fix exactly these problems: " ++ ((retry.errors default []) joinBy "; ")) else "")
  }]
}
