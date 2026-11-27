---
name: aria-adr
description: Draft an ARIA architecture decision record (ADR) in docs/adr/ when a change picks between real alternatives. Writes the file only after Abdullah approves the draft. Use for design choices, not for routine code changes.
model: sonnet
effort: medium
disable-model-invocation: true
---

# aria-adr

Adapted from ECC `skills/architecture-decision-records` (github.com/affaan-m/ECC, MIT, commit 4adeee6).
Changed for ARIA: an ADR is a decision Abdullah approves, so drafts stay in the chat until he says yes.

## When to use

- The change picks between two or more real options (for example a runtime model, a system of record, a provider).
- Skip it for bug fixes, renames and anything one option clearly wins.

## Steps

1. Read the existing ADRs in `docs/adr/` so the number and tone match. Next number = highest + 1.
2. Draft the ADR using the template below. Keep it under one page.
3. Show the draft in chat. Do not write the file yet.
4. Only after Abdullah says yes: write `docs/adr/NNNN-short-title.md` and add a line to the ADR index if one exists.

## Template

```markdown
# NNNN. <Title in plain words>

Status: Proposed | Accepted | Superseded by NNNN
Date: YYYY-MM-DD

## Context
What problem, and which facts about ARIA force a choice.

## Options
- A: ...  (cost, risk, what it makes easy, what it makes hard)
- B: ...

## Decision
One paragraph. Say which option and why, in plain words.

## Consequences
What gets easier, what gets harder, what we must check later (name the gate or eval).
```

## Rules

- Never mark an ADR Accepted yourself. Abdullah sets the status.
- Never edit an accepted ADR's decision. Write a new ADR that supersedes it.
- Name the eval or gate that will decide the question when the decision depends on measurement (for example ADR-0002 uses the Phase 6 eval).
- Report under 300 words.
