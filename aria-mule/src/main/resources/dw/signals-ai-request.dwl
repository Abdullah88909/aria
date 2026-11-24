%dw 2.0
// 0.8.1 AI signal reader, step 2 (0.9.2: "\$" escaped in the example; a bare "$" is DataWeave syntax and crashed this file): ask the AI to READ the numbered results and judge what each one says about this company.
// The AI only classifies and quotes. Mule then checks every quote word for word (signals-ai-verify.dwl) before it counts.
output application/json
// Settings (model routing: ai.signals.model).
var cfg = vars.signalsAiConfig default {}
// The candidates.
var c = vars.aiCandidates
// The layout we want back.
var layout = {findings: [{result: "R1", "type": "funding", quote: "exact words copied from that result's title or snippet", amount: "\u002450M or null"}]}
---
{
  model: (cfg.model default p('ai.model')) as String,
  max_tokens: (cfg.maxTokens default 1200) as Number,
  (thinking: {"type": "disabled"}) if (cfg.reasoningOff default true),
  temperature: 0,
  stream: false,
  system: "You read web search results about one company and report buying signals. Return ONE JSON object only, no prose, starting with { and ending with }. Layout: " ++ write(layout, "application/json", {indent: false})
    ++ " Types: funding = THIS company itself raised money (a round, tender offer or investment INTO it; not its investors' news, not stock moves, not an IPO, not money it spent); hiring = THIS company is hiring or growing its team; event = a concrete recent business event at THIS company (new product launch, leadership hire, expansion, acquisition, major partnership)."
    ++ " Rules: report only results that clearly show one type for THIS company; skip the rest. quote must be copied exactly, character for character, from that result's title or snippet (12-200 characters). amount only for funding and only if it appears in the quote. At most one finding per result.",
  messages: [{
    role: "user",
    content: "COMPANY: " ++ (c.company as String) ++ " (" ++ (vars.lookupDomain as String) ++ ")\nRESULTS: " ++ write((c.items default []) map ((r) -> {id: r.id, title: r.title, snippet: r.snippet, date: r.date}), "application/json", {indent: false})
  }]
}
