%dw 2.0
// Allowlist check: blocks dispatch to any address not in the two test inboxes (AC-048).
// Input: payload = {recipient: String}
// vars.outreachTestInboxes: comma-separated list of allowed addresses (Mule property)
// Output: {ok: true} or {ok: false, error: "RECIPIENT_NOT_ALLOWED", recipient_domain: String}
output application/json
---
do {
  var allowed = ((vars.outreachTestInboxes default "") splitBy ",") map trim($) filter ($ != "")
  var recipient = trim(payload.recipient default "")
  // Only expose the domain in the error — never log the full address
  var parts = recipient splitBy "@"
  var domain = if (sizeOf(parts) > 1) parts[1] else ""
  ---
  if (allowed contains recipient)
    {ok: true}
  else
    {ok: false, error: "RECIPIENT_NOT_ALLOWED", recipient_domain: domain}
}
