%dw 2.0
// Build the Anthropic Messages API request body that asks the AI to draft one ICP (0.7.2: fast and short; 0.7.3: firmer weights and bands rules).
// - model and max_tokens come from vars.proposeConfig (ai.propose.model, ai.propose.maxTokens; see dw/icp-propose-config.dwl).
// - Reasoning is turned off with thinking {type: "disabled"} unless ai.propose.reasoning is "on".
//   and https://docs.anthropic.com/en/api/messages (ThinkingConfigDisabled {type: "disabled"}).
// - One compact example instead of the whole icp.json; JSON only; the answer must start with "{".
// No tools are offered: the AI only writes JSON, which Mule then checks with icp-validate.dwl.
output application/json
// The settings (defaults if missing).
var cfg = vars.proposeConfig default {}
// One small, valid example in the exact layout (3 criteria; real drafts use 3 to 7).
var example = {
  name: "Mid-size US insurers", version: "draft",
  intent: {offer:"Claims software", buyer:"Mid-size US insurers", stages:[], countries:["United States"], industries:["Insurance"], minEmployees:null, maxEmployees:null, other:[], signals:[]},
  tiers: [{tier: "A", min: 80}, {tier: "B", min: 60}, {tier: "C", min: 40}, {tier: "D", min: 0}],
  criteria: [
    {id: "employees", "type": "employee_bands", field: "size", weight: 40, reason: "Mid-size teams feel the pain most.", bands: [{min: 500, points: 40}, {min: 100, points: 20}, {min: 0, points: 0}]},
    {id: "industry", "type": "keyword_groups", field: "industry", weight: 35, reason: "Insurers are the core market.", groups: [{points: 35, keywords: ["insurance"]}, {points: 15, keywords: ["financial services"]}]},
    {id: "region", "type": "value_list", field: "country", weight: 25, reason: "We only sell in the US.", groups: [{points: 25, values: ["united states", "usa", "us"]}]}
  ],
  pain_points: ["Slow claims handling", "Rising support costs", "Legacy phone systems"]
}
---
{
  // Which model to use: ai.propose.model (falls back to ai.model).
  model: (cfg.model default p('ai.model')) as String,
  // Output cap: enough for one ICP once reasoning is off (ai.propose.maxTokens, default 3000).
  max_tokens: (cfg.maxTokens default 3000) as Number,
  // Reasoning off (documented Messages on/off switch), unless ai.propose.reasoning is "on".
  (thinking: {"type": "disabled"}) if (cfg.reasoningOff default true),
  // Steady, format-following output.
  temperature: 0.2,
  // One complete answer, not streamed.
  stream: false,
  // Short rules.
  system: "Return ONE JSON object for the seller’s ICP. No prose. The answer must start with { and end with }. Follow this example: " ++ write(example, "application/json", {indent: false})
    ++ " Allowed criteria (id/type/field): funding_stage/value_list/funding_stage, employees/employee_bands/size, industry/keyword_groups/industry, revenue/money_bands/annual_revenue, funding/money_bands/total_funding_usd, region/value_list/country, tech_stack/keyword_groups/technologies, company_type/value_list/type. Include only relevant criteria, each once."
    ++ " Separate what we sell from who buys. Use one editable buyer sentence. Record explicit hard requirements in intent. Empty arrays and null bounds mean unspecified. Use other for further mandatory conditions needing evidence. Keep signals optional. Never infer buyer industry, geography, size or installed tools from the offer. An investor or accelerator affiliation belongs in other. Only add funding stages explicitly named by the seller. Expand explicit ranges into their individual stages. Score only criteria justified by the description. Funding dollars and employees cannot prove a round."
    ++ " Use standard industry names and company types. employee_bands and money_bands criteria use \"bands\": [{min,points}], never groups. Use 3 or 4 bands where supported. Include min 0. keyword_groups use groups with keywords; value_list uses groups with values. Scoring keywords and values are lowercase. In intent.industries use the proper industry names. Never copy example targets or weights into an unrelated profile. Weights are whole numbers adding up to exactly 100; 90 or 110 is wrong. Points range from 0 to weight."
    ++ " Give each criterion a one-sentence reason and 3–6 short pain_points for the buyer. Apply the requested broad, balanced or strict scoring. Name the buyer audience in <=60 characters; version draft.",
  // The conversation so far (the request, plus a fix-it turn on retry); must be a list.
  messages: if (vars.proposeMessages is Array) vars.proposeMessages else []
}
