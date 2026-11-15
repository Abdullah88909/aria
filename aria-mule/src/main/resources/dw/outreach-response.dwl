%dw 2.0
// 0.8.0 Engage: the reply of POST /api/v1/outreach/draft. Nothing is sent or saved: a human reviews, edits and approves.
output application/json
// The guardrail result.
var c = vars.outreachCheck
// Evidence by id, to attach sources to each claim.
var evById = (vars.outreachEvidence default []) reduce ((e, acc = {}) -> acc ++ {(e.id): e})
---
{
  // Who it is for.
  domain: vars.outreachRequest.domain,
  // Company name when known.
  company: vars.brief.company default null,
  // The verdict that framed the email.
  verdict: vars.brief.verdict,
  // Passed the guardrail?
  ok: c.ok,
  // The draft (subject + body with {{first_name}} / {{sender_name}} placeholders).
  draft: if (c.ok) c.draft else null,
  // Each claim with the evidence behind it (text and source link).
  citations: if (c.ok) (c.claims map ((cl) -> {claim: cl.text, evidence: cl.evidence map ((id) -> {id: id, kind: evById[id].kind, text: evById[id].text, source_url: evById[id].source_url default null, as_of: evById[id].as_of default null})})) else [],
  // Suggested roles to contact (AI suggestion from the ICP's pain points; no names or emails are guessed).
  roles_to_target: c.roles_to_target default [],
  // What the guardrail checked.
  guardrail: {checks: c.checks, errors: c.errors, attempts: vars.outreachAttempt default 1},
  // All evidence Mule gave the AI.
  evidence: vars.outreachEvidence default [],
  // Model and token use.
  model: vars.reply.model default null,
  usage: vars.usage default {},
  // Never sent automatically.
  sent: false,
  // Trace ID.
  correlation_id: correlationId
}
