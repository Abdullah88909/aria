---
name: aria-contract
description: Change an ARIA HTTP API contract-first. Edit the OpenAPI file first, then the flow and tests, then check the implementation against the schema. Use when a request or response shape changes.
model: sonnet
effort: medium
---

# aria-contract

Adapted from ECC `skills/contract-first` (github.com/affaan-m/ECC, MIT, commit 4adeee6).
Changed for ARIA: the contract is `aria-mule/api/aria-api.yaml`. Until the schema check is in
`scripts/verify.sh`, a contract change is reported as NOT PERFORMED, not PASS.

## Steps

1. **Schema first.** Edit `aria-mule/api/aria-api.yaml` (create it if missing). Describe the new
   request or response, its errors and its status codes. Show the diff in chat.
2. **Acceptance criteria.** If the change is behaviour, run `/aria-spec` first. Do not build before
   Abdullah approves the criteria.
3. **Tests first.** Add or change the DataWeave test in `tests/aria-dwtest.py` (read only the located
   lines, the file is about 150 KB) so it fails on the current code.
4. **Implement.** Change the flow and DataWeave until the test passes. Keep unrelated fields unchanged.
5. **Check.** Run `bash scripts/verify.sh dw canary`. If a schema check exists, run it too.

## Rules

- Breaking changes (removed field, changed meaning, new required field) need an ADR (`/aria-adr`) and
  Abdullah's approval. Additive, optional fields do not.
- Never change an error code's meaning. Add a new code instead.
- No secrets or customer data in examples in the schema.
- Report under 300 words: what changed in the contract, which tests prove it, what is NOT PERFORMED.
