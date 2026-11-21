---
phase: 3
area: lwc-evidence-panel
status: approved
approved_by: Abdullah
approved_date: 2026-11-21
---

# LWC evidence panel — Account page (Phase 3)

**Goal:** An Account page component that shows the rep ARIA's current decision — four
readings, action, evidence behind it, and an assumption ledger. The rep can correct any
evidence item; the correction is stored and the action recomputes on screen. This is the
demo moment: franchise correction flips Contact → Research.

**In scope:**
- `ariaEvidencePanel` LWC component placed on the Account Lightning Record Page
- Apex controller `ARIAEvidencePanelController` — query and write
- Apex action-rules class `ARIAActionRules` — deterministic recompute in Apex (mirrors
  Phase 2 DataWeave rules; MuleSoft integration is a later AC)
- LWC Jest tests
- Apex unit tests (≥ 90% coverage on new classes)

**Out of scope:**
- Calling MuleSoft to recompute (Phase 3 recompute is Apex-only)
- Monday queue LWC (next behaviour)
- Creating a new Recommendation from scratch in the LWC (Mule writes those)
- Editing or deleting existing Evidence Items or Recommendations

**Risk table:**

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `submitCorrection` inserts Correction then fails to update Recommendation — partial write | Medium | High | AC-039: both DML ops in one Apex transaction; test the rollback path |
| Two reps correcting the same Recommendation simultaneously — last write wins | Low | Low | No lock in Phase 3; acceptable for a 2–10 person team |
| LWC wire query returns stale data after correction — UI shows old action | Medium | Medium | AC-037: `refreshApex` called after submitCorrection resolves |

---

### AC-033: ariaEvidencePanel LWC scaffold

- **Seller case:** none
- **Scenario:** `aria-sf/` has no LWC directory
- **Action:** create `force-app/main/default/lwc/ariaEvidencePanel/` with component files;
  add `ariaEvidencePanel.js-meta.xml` exposing the component for use on the Account Record
  Page; add `package.json` with `@salesforce/sfdx-lwc-jest` to `aria-sf/`
- **Expected:** `cd aria-sf && npm run lint` exits 0; `npm test` exits 0 (zero tests, zero
  failures on empty component); component appears in the Lightning App Builder "Custom"
  panel when deployed to `aria-dev`
- **Must not:** add the component to any page layout automatically — placement is manual
- **Verification:** `npm run lint` and `npm test` exit 0;
  `sf project deploy validate --target-org aria-dev --source-dir force-app` exits 0
- **Priority:** Required
- **Status:** approved

---

### AC-034: Panel displays the four readings and action

- **Seller case:** Stockwise case 1 (Harbor & Pine — Action = Contact before correction)
- **Scenario:** Account page loads; Account has one `ARIA_Recommendation__c` with
  `Fit__c = strong`, `Timing__c = hot`, `Evidence_Coverage__c = sufficient`,
  `Relationship__c = none`, `Action__c = Contact`
- **Action:** component mounts and wires `getLatestRecommendation(accountId)` via `@wire`
- **Expected:** four labelled chips — Fit: Strong, Timing: Hot, Evidence Coverage:
  Sufficient, Relationship: None — and a prominently labelled action badge "Contact";
  `Run_At__c` shown as a human-readable date; display labels used, not raw API values
- **Must not:** show readings from a Recommendation linked to a different Account; render
  raw API names (`strong`, `hot`) as the visible label
- **Verification:** Jest test `ariaEvidencePanel.test.js::displaysReadingsAndAction` passes
  with wired mock data; `npm test` exits 0
- **Priority:** Required
- **Status:** approved

---

### AC-035: Panel lists evidence items

- **Seller case:** Stockwise case 1 ("8 new locations announced" is the first evidence item)
- **Scenario:** the Recommendation has at least one `ARIA_Evidence_Item__c` child record
- **Action:** component renders the evidence list section
- **Expected:** each item shows: `Entity__c`, `Item_Type__c` label (Fact / Inference),
  `Event_Date__c`, `Verification_Status__c` badge, `Passage__c` truncated to ≤ 200 chars,
  and a "Source" link to `Source_URL__c` when present; items with
  `Verification_Status__c = failed` are visually distinguished (red badge)
- **Must not:** render `Passage__c` untruncated in the list view; show evidence items from
  a different Recommendation
- **Verification:** Jest tests `displaysEvidenceItems` and `displaysFailedItemDistinctly`
  pass; `npm test` exits 0
- **Priority:** Required
- **Status:** approved

---

### AC-036: Panel shows corrections ledger

- **Seller case:** Stockwise case 1 (after franchise correction submitted)
- **Scenario:** the Recommendation has one or more `ARIA_Correction__c` child records
- **Action:** component renders the corrections section below the evidence list
- **Expected:** each correction shows: `Corrected_By__c` (user name), `Corrected_At__c`
  (date), `Reason__c`, `Action_Before__c → Action_After__c` as a readable arrow transition
  (e.g. "Contact → Research"); corrections ordered newest-first
- **Must not:** allow editing or deleting a displayed correction from the LWC
- **Verification:** Jest test `displaysCorrectionLedger` with two mock corrections passes;
  `npm test` exits 0
- **Priority:** Should
- **Status:** approved

---

### AC-037: Rep submits a correction and action recomputes on screen

- **Seller case:** Stockwise case 1 (the demo exit criterion — franchise correction flips
  Contact → Research)
- **Scenario:** Recommendation has `Action__c = Contact`; Evidence Item "8 new locations"
  has `Verification_Status__c = verified`
- **Action:** rep clicks "Correct" on that evidence item, sets override
  `Verification_Status__c = failed`, enters
  `Reason__c = "These are franchise-owned locations — buying authority is unclear"`,
  clicks Submit
- **Expected:**
  1. `ARIAEvidencePanelController.submitCorrection` called with evidence item Id,
     overridden verification status, reason, and current user Id
  2. New `ARIA_Correction__c` inserted with `Action_Before__c = Contact`,
     `Action_After__c = Research`
  3. `ARIA_Recommendation__c.Action__c` updated to `Research` in the same Apex transaction
  4. LWC calls `refreshApex` after promise resolves; action badge updates to "Research"
     without full page reload
  5. New correction appears at the top of the corrections ledger
- **Must not:** edit `ARIA_Evidence_Item__c.Verification_Status__c` directly; show
  `Action_After__c = Research` before the Apex call resolves; allow submission with blank
  `Reason__c`
- **Verification:** Apex test
  `ARIAEvidencePanelControllerTest.testFranchiseCorrectionFlipsToResearch` passes; Jest
  test `submitsCorrection_updatesActionBadge` passes; `npm test` and deploy validate exit 0
- **Priority:** Required
- **Status:** approved

---

### AC-038: Empty state when Account has no recommendation

- **Seller case:** none
- **Scenario:** Account page loads; no `ARIA_Recommendation__c` exists for this Account
- **Action:** `getLatestRecommendation` returns null
- **Expected:** component renders placeholder: "No ARIA analysis yet for this account." —
  no spinner, no error toast, no blank panel
- **Must not:** throw a JavaScript error; render any reading chip or evidence row
- **Verification:** Jest test `showsEmptyState` with null wire result passes;
  `npm test` exits 0
- **Priority:** Required
- **Status:** approved

---

### AC-039 (Risk): Correction write failure leaves Recommendation unchanged

- **Seller case:** none
- **Scenario:** `submitCorrection` is called; the `ARIA_Correction__c` insert succeeds but
  the `ARIA_Recommendation__c` update fails (e.g. record locked)
- **Action:** Apex method encounters a DmlException on the Recommendation update
- **Expected:** the entire transaction rolls back — no Correction record is persisted;
  `ARIA_Recommendation__c.Action__c` is unchanged; LWC receives the error and shows a
  toast: "Could not save correction. Please try again."; correction form stays open with
  the rep's input intact
- **Must not:** leave a Correction record without a matching Action update on the
  Recommendation; silently swallow the error
- **Verification:** Apex test
  `ARIAEvidencePanelControllerTest.testWriteFailureRollsBack` passes; Jest test
  `showsErrorToastOnFailure` passes
- **Priority:** Required
- **Status:** approved

---

## Assumptions confirmed before build

1. Recompute trigger for the franchise case: a timing evidence item with
   `Verification_Status__c = failed` → action rule 3 → Research (buying authority unclear).
   No additional flag needed beyond the overridden verification status.
2. `getLatestRecommendation` returns the single most recent Recommendation by `Run_At__c`
   for the Account. Older recommendations are not browsable in Phase 3.
3. The correction form overrides `Verification_Status__c` only. Other field overrides
   (e.g. `Item_Type__c`) are out of scope for Phase 3.
4. `npm` and LWC Jest (`@salesforce/sfdx-lwc-jest`) will be added to `aria-sf/package.json`
   as part of AC-033.
5. The Account Record Page in `aria-dev` is updated manually by Abdullah after deploy —
   no `.flexipage` metadata in the SFDX project for Phase 3.
