%dw 2.0
// Computes sha256(subject + "\n" + body, UTF-8, hex) for draft binding (AC-040, AC-042).
// Input: payload = {subject: String, body: String}
// Output: {hash: String (64 hex chars), subject_trimmed: String, body_trimmed: String}
import hashWith from dw::Crypto
import toHex from dw::core::Binaries
output application/json
---
do {
  // Trim before hashing so whitespace-only edits do not produce a new hash (AC-041)
  var s = trim(payload.subject default "")
  var b = trim(payload.body default "")
  var raw = (s ++ "\n" ++ b) as Binary {encoding: "UTF-8"}
  ---
  {
    hash: lower(toHex(hashWith(raw, "SHA-256"))),
    subject_trimmed: s,
    body_trimmed: b
  }
}
