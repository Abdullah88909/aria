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
  system: "Return ONE JSON object only: an Ideal Customer Profile (ICP) for the seller described by the user. No prose, no code fences. Your answer must start with { and end with }."
    // The layout.
    ++ " Same layout as this example: " ++ write(example, "application/json", {indent: false})
    // Allowed criteria.
    ++ " Allowed criteria (id: type, field): employees: employee_bands, size; industry: keyword_groups, industry; revenue: money_bands, annual_revenue; funding: money_bands, total_funding_usd; region: value_list, country; tech_stack: keyword_groups, technologies; company_type: value_list, type. Use 3 to 7, each id once."
    // 0.9.3: company_type and industry must use the labels Clay stores, or nothing can ever match.
    ++ " company_type values only: public company, privately held, nonprofit, government agency, educational. Industry keywords: LinkedIn industry names (lowercase), e.g. software, healthcare, dental, clinic, medical practice, wellness, financial services, insurance, retail, education, legal. Use closest standard name; never invent descriptive phrases."
    // Which list each criterion type uses (0.7.3: the free model put "groups" on money_bands).
    ++ " employee_bands and money_bands criteria use \"bands\": [{min, points}] and never groups. keyword_groups criteria use \"groups\" with \"keywords\". value_list criteria use \"groups\" with \"values\". Set band numbers from the description; do not copy the example's numbers."
    // Numbers (0.7.3: the weights rule is stated more firmly).
    ++ " Weights are whole numbers adding up to exactly 100: add them up before you answer; 90 or 110 is wrong. Points are whole numbers from 0 to the criterion's weight. Every band list has a band with min 0. Keywords and values are lower-case, up to 60 characters."
    // Reasons, pain points, level, name.
    // 0.7.6: always an industry criterion, graded bands in the right direction, so scores spread between companies.
    ++ " Always include the industry criterion. Include revenue or funding unless the description says money does not matter. Give employee_bands and money_bands 3 or 4 bands, with the MOST points on the size the seller fits best (for most B2B sellers bigger companies get more points; only give small companies more points when the description says it sells to small businesses). Never give one band full points for everyone (min 0 with all the points)."
    ++ " Every criterion has a reason (one sentence, max 300 characters). pain_points: 3 to 6 short texts. Level broad = generous points for partial fits, balanced = normal, strict = points only for close fits. name: max 60 characters; version: \"draft\". Use only facts from the description; never name real companies.",
  // The conversation so far (the request, plus a fix-it turn on retry); must be a list.
  messages: if (vars.proposeMessages is Array) vars.proposeMessages else []
}
