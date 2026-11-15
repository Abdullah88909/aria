%dw 2.0
// 0.8.0 MCP draft_outreach: the outreach request from an approved tool call (domain and profile were already checked by the gatekeeper).
// Optional persona (<= 80 chars), seller (<= 800 chars) and tone are tidied here; anything odd is dropped, never passed on raw.
output application/java
// Optional text: trimmed, cut to max characters; null when missing, blank or not text.
fun opt(v, max) = if ((v is String) and (not isEmpty(trim(v as String)))) (do { var t = trim(v as String) --- if (sizeOf(t) > max) t[0 to max - 1] else t }) else null
// Allowed tones.
var tones = ["concise", "warm", "direct"]
// The tone the agent asked for, lower-case.
var tone = if (payload.tone is String) lower(trim(payload.tone as String)) else "concise"
---
{
  // Same shape as dw/outreach-validate.dwl.
  ok: true,
  // Checked domain.
  domain: vars.toolCall.query,
  // Checked profile name, or null.
  profile: vars.toolCall.profile default null,
  // Who to write to.
  persona: opt(payload.persona, 80),
  // What the seller sells.
  seller: opt(payload.seller, 800),
  // concise (default), warm or direct.
  tone: if (tones contains tone) tone else "concise"
}
