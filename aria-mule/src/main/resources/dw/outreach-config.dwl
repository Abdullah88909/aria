%dw 2.0
// 0.8.0 Engage settings (model routing): each AI task picks its own model in config, so it can change without a rebuild.
// ai.outreach.model (falls back to ai.model), ai.outreach.maxTokens, ai.outreach.timeoutMs, ai.outreach.reasoning ("off" by default).
output application/java
// Bring in "try".
import try from dw::Runtime
// Text property, or the fallback when missing or blank.
fun text(name, dflt) = do { var v = trim((p(name) default "") as String) --- if (isEmpty(v)) dflt else v }
// Whole-number property kept between lo and hi, or the fallback.
fun num(name, dflt, lo, hi) = do { var n = try(() -> (p(name) default dflt) as Number).result default (dflt as Number) --- max([lo, min([hi, floor(n as Number)]) default lo]) default lo }
---
{
  // Gateway model id for outreach drafts.
  model: text('ai.outreach.model', text('ai.model', "nvidia/nemotron-3.5-lightning-free")),
  // Output token cap.
  maxTokens: num('ai.outreach.maxTokens', "1500", 300, 8000),
  // Reasoning off unless set to "on" (faster, and the model writes the JSON instead of thinking).
  reasoningOff: lower(text('ai.outreach.reasoning', "off")) != "on"
}
