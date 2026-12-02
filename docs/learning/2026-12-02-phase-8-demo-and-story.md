# Phase 8 — Demo and story

**Date:** 2026-12-02
**Branch:** `docs/phase-8-demo` → PR #61

## What we built

- `specs/demo/AC-186-190-phase-8-demo.md` — five ACs for the GTM startup demo
- `docs/demo/script.md` — six-step demo walkthrough (aria-web + Salesforce LWC)
- `docs/demo/manager-narrative.md` — 133-word pitch for a non-technical audience
- `docs/demo/engineer-narrative.md` — 134-word pitch for a technical audience
- `tests/fixtures/gtm-startup-icp.json` — demo ICP fixture (Series A–E, 4 buying signals)
- 6 new offline DataWeave checks (AC-186 ICP validation, AC-190 allowlist guard)

## What we learned

**The ICP is ARIA itself.** The most compelling demo is ARIA selling to Series A–E startups — it's
real, not a fictional Stockwise scenario. The product demonstrates itself.

**The right architecture came into focus this session.** Through reviewing PRs 54–57, it became
clear that the ideal prospector shape is: AI at search strategy (Claude proposes the plan) + AI
at explanation (Claude writes the why), with deterministic qualification and ranking in between.
PRs 55–57 converged on this — the AI query removal in #54 was a step back, but #57 restored
Claude-led search planning.

**Approve + dispatch lives in the Salesforce LWC, not aria-web.** The engage component in
aria-web saves the draft and syncs to CRM. The approve and dispatch buttons are in the
`ariaEvidencePanel` LWC on the Account record. This is the right governance model — the rep
reviews in Salesforce where the full CRM context is visible.

**Demo script should reference exact UI surfaces.** The first draft of Step 6 said "approve in
aria-web" which was wrong. Reading the LWC source revealed the actual flow. Always trace the
code before writing instructions.

## What remains

AC-187 (live discovery), AC-188/189 (narrative delivery timing), and AC-190 (real send) are
manual verification steps — no code gate can substitute for running the actual demo.

## Cost

Not recorded (session did not reach `/usage` limit).
