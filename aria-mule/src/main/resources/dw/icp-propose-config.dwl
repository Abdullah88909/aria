%dw 2.0
// Settings for POST /api/v1/icp/propose (0.7.2, checked again in 0.7.3), from properties (defaults in config/cloud.yaml).
// model: ai.propose.model (default nvidia/nemotron-3.5-lightning-free, the same free model as ai.model).
// 0.7.3: a free-model test kept Nemotron: reflection/beam-free and humansand/ampersand-v0.1 answer 403 on a free-tier gateway account.
// maxTokens: ai.propose.maxTokens (default 3000; enough for one ICP once reasoning is off).
// reasoningOff: ai.propose.reasoning "off" (default) sends thinking {type: "disabled"}; "on" leaves thinking out.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Text property, or the fallback when missing or blank.
fun text(name, dflt) = do { var v = trim((p(name) default "") as String) --- if (isEmpty(v)) dflt else v }
// Whole-number property kept between lo and hi, or the fallback.
fun num(name, dflt, lo, hi) = do { var n = try(() -> (p(name) default dflt) as Number).result default (dflt as Number) --- max([lo, min([hi, floor(n as Number)]) default lo]) default lo }
---
{
  // Gateway model id for drafting (falls back to ai.model).
  model: text('ai.propose.model', text('ai.model', "nvidia/nemotron-3.5-lightning-free")),
  // Output token cap (500-16000).
  maxTokens: num('ai.propose.maxTokens', "3000", 500, 16000),
  // Turn reasoning off unless ai.propose.reasoning is "on".
  reasoningOff: lower(text('ai.propose.reasoning', "off")) != "on"
}
