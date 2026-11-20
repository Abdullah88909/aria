---
name: aria-spec
description: Turn an ARIA feature request or weak point into numbered acceptance criteria (AC-NNN) with scenario, action, expected result, must-not, verification and priority, written to specs/. Use before building any new behaviour, or when a request is ambiguous or touches CRM writes, email, secrets or external APIs.
model: sonnet
effort: medium
---

# aria-spec

Adapted from ECC `skills/intent-driven-development` (github.com/affaan-m/ECC, MIT, commit 4adeee6).
Changed for ARIA: criteria are tied to the seller cases in `docs/PLAN.md` Part A, and once
Abdullah approves them they are judge-owned (a build loop cannot edit `specs/**`).

## Steps

1. **Read first.** `docs/PLAN.md` (Part A for product intent), `specs/current/` (what the code does
   today), the code and tests involved. Find technical facts yourself; do not ask for them.
2. **Do not invent business rules.** Pricing, target customer, compliance and policy come from
   Abdullah or the plan. If unknown, write them as *Assumptions — to confirm*.
3. **Pick the depth.** Quick (3–7 ACs) for low-risk changes. Full (add a risk table and rollback AC)
   when the change touches Salesforce writes, sending email, secrets, idempotency or public routes.
4. **Write each AC so a machine can check it.** No "correctly", "securely" or "fast" without a number
   or an observable result.
5. **Anchor to a seller case** when one fits (Stockwise cases 1–5 in Part A §A2).
6. **Present, then write.** Show the ACs. Only after Abdullah approves, write
   `specs/<area>/AC-NNN-<slug>.md` (next free number across `specs/`). Mark the status `approved`.
7. **Revisions.** If an AC proves impossible during build, mark it `[revised]` with the reason and
   re-present only the changed AC. Never silently relax an AC.

## AC format

```markdown
### AC-001: <short title>
- Seller case: <Stockwise case N, or none>
- Scenario: <starting state>
- Action: <trigger>
- Expected: <observable result>
- Must not: <prohibited side effect>
- Verification: <test name / command / eval case>
- Priority: Required | Should | Could
- Status: draft | approved | [revised] (reason)
```

Wrap the set with Goal, In scope, Out of scope and Assumptions — to confirm.
