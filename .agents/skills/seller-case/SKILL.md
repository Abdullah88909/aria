---
name: seller-case
description: Author a labelled synthetic ARIA seller case (signals, CRM state, and a proposed expected decision) as a fixture. Use when a new test scenario is needed for the decision rules or the eval. Fictional companies on .example domains only.
model: sonnet
effort: medium
---

# seller-case

New skill for ARIA (not from ECC). Keeps fixtures synthetic and labels owned by Abdullah.

## What a case contains

- A seller (use `config/sellers/stockwise.yml` as the default, or name another).
- One account: fictional name, `.example` domain, location, and the facts a rep would know.
- Signals as dated, quoted evidence items: entity, event date, publication date, passage, source
  (fictional URL). Include at least one trap when the case is about one (wrong entity, repost,
  franchise, existing customer, renewed incumbent, opted-out contact).
- CRM state: relationship, owner, open opportunity, opt-out. Use the same field names as the
  Salesforce objects in `aria-sf/`.

## Steps

1. Write the fixture to `evals/fixtures/<phase>/<case-id>.yml` (the directory is builder-writable).
2. Propose the expected action and reason in a separate draft file, `evals/fixtures/<phase>/<case-id>.expected-proposal.md`.
   Do NOT write to `evals/expected/`. Abdullah moves a proposal there after he approves it.
3. Run `python3 scripts/validate-eval-set.py` on the fixture if it applies to that script.
4. Report: case id, the trap it tests, the proposed action and why, and the file paths.

## Rules

- Synthetic data only. No real company, person, email address or phone number.
- Domains end in `.example` or `.test`.
- No secrets, keys or real CRM ids.
- One trap per case where possible. A case with no trap says so.
