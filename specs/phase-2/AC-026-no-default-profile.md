---
phase: 2
area: icp-profiles
status: approved
approved_by: Abdullah
approved_date: 2026-11-20
---

# No built-in default ICP profile (Phase 2)

**Goal:** ARIA scores a company only against a profile the user has named or supplied.
No profile is ever chosen silently. The built-in "Likely MuleSoft buyer" profile is removed
as a default.

**Why:** a silent default means a result can look normal while scoring the wrong buyer.
A rep must always know which profile produced the answer.

## AC-026-01: a request with no profile is refused

- **WHEN** a discover, score or decision request names no profile and sends no inline ICP
- **THEN** the response is `400` with error `ICP_REQUIRED` and a message that names the
  missing field
- **AND** no provider call, no cache write and no Clay budget use happens
- **MUST NOT** fall back to `icp.json` or to any other profile

## AC-026-02: a named profile is used exactly

- **WHEN** a request names a saved profile that exists
- **THEN** that profile's criteria, weights, disqualifiers and triggers are used, and
  `meta.icp_profile` shows its name and version
- **MUST NOT** use a profile with a similar name, or a built-in one

## AC-026-03: an unknown profile is refused

- **WHEN** a request names a profile that does not exist
- **THEN** the response is `404` with error `ICP_PROFILE_NOT_FOUND`
- **MUST NOT** fall back to any other profile

## AC-026-04: the built-in file is not a profile

- **WHEN** the app starts
- **THEN** `icp.json` is not listed as a saved profile, cannot be selected by name, and is
  not loaded at request time
- **AND** it may remain in the repo only as a template under `config/templates/`, labelled
  as not a profile

## AC-026-05: the old name is refused, not remapped

- **WHEN** a request names `default` or `likely-mulesoft-buyer`
- **THEN** the response is `404` with error `ICP_PROFILE_NOT_FOUND`
- **MUST NOT** map either name to a profile

## Invariants

- Every result shows the profile it was scored against.
- A run with no profile never touches the Clay budget or the reply cache.

## Verification

- DataWeave tests in `tests/aria-dwtest.py`, one per AC-026 sub-item, each failing on the
  current code before the change (RED first).
- The eval fixtures in `evals/fixtures/` name their profile explicitly. No fixture relies
  on a default.

## Out of scope

- The web interface (a separate criterion, AC-027, to be written).
- Changing the scoring rules themselves.
- Migrating existing saved profiles.

## Open questions

- Does the web console send a profile on every request? If yes, AC-026-01 is a no-op for
  the UI, and only the API needs the refusal.
