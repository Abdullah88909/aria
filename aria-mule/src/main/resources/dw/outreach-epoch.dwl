%dw 2.0
// Decides whether a new draft is a content change and what epoch to assign (AC-040, AC-041).
// Input: payload = {newSubject, newBody, newRecipient, existingSubject?, existingBody?, existingRecipient?, existingEpoch?}
// Output: {changed: Boolean, epoch: Number}
// Whitespace-only differences in subject, body, or recipient do not count as a change.
output application/json
---
{
  // Compare trimmed values — whitespace-only edits must not bump epoch (AC-041)
  changed: (trim(payload.newSubject default "") != trim(payload.existingSubject default ""))
        or (trim(payload.newBody default "") != trim(payload.existingBody default ""))
        or (trim(payload.newRecipient default "") != trim(payload.existingRecipient default "")),
  // Epoch starts at 1 for the first draft (existingEpoch absent = 0); bumps on every content change
  epoch: if (
    (trim(payload.newSubject default "") != trim(payload.existingSubject default ""))
    or (trim(payload.newBody default "") != trim(payload.existingBody default ""))
    or (trim(payload.newRecipient default "") != trim(payload.existingRecipient default ""))
  )
    (payload.existingEpoch default 0) + 1
  else
    (payload.existingEpoch default 0)
}
