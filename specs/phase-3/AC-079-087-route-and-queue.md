# AC-079–087: Phase 3 gaps — Route field and Monday queue

**Approved:** 2026-11-23
**Phase:** 3b — Phase 3 gaps (retrofitted)
**Branch:** `feat/phase-3b-route-and-queue`

## Goal

Complete the two Phase 3 deliverables that shipped without being specced or built: a `Route__c`
field that tells a rep *how* to reach an account, and a Monday queue LWC that shows each rep
their top 5 prioritised accounts for the day.

## In scope

- `Route__c` picklist field on `ARIA_Recommendation__c`
- DataWeave rule that derives Route from Action + Relationship
- Route displayed in `ariaEvidencePanel` LWC
- `ariaQueue` LWC on a Salesforce App page showing top-5 accounts ranked by action
- Apex controller method for the queue query
- LWC Jest and Apex test coverage

## Out of scope

- Editing action from the queue (read + navigate only)
- Slack or email alerts from the queue
- Capacity configuration UI (default 5 is a constant)
- "What changed" diff engine beyond what's already on the record (use `What_Would_Change__c` as the change hint for now)

## Assumptions — to confirm

None. All rules are derived from existing field values already on `ARIA_Recommendation__c`.

---

### AC-079: `Route__c` field added to `ARIA_Recommendation__c`
- Seller case: Stockwise case 1 (Harbor & Pine → Contact; no prior relationship)
- Scenario: `ARIA_Recommendation__c` has no `Route__c` field
- Action: field metadata created at `aria-sf/.../ARIA_Recommendation__c/fields/Route__c.field-meta.xml`
- Expected: Picklist with values `cold_outreach`, `warm_intro`, `inbound_follow_up`, `research_only`, `none`. Not required (Mule sets it; older records have null). `ARIA_Rep.permissionset-meta.xml` grants read; not editable by rep.
- Must not: make the field required or set a default value in metadata
- Verification: `sf project deploy start --source-dir aria-sf --target-org aria-dev` exits 0; `grep Route__c` matches in object fields
- Priority: Required
- Status: approved

---

### AC-080: DataWeave route rule — `recommendation-route.dwl`
- Seller case: Stockwise case 1 (Contact + none → cold_outreach); case 2 (Contact + open_opportunity → warm_intro)
- Scenario: `recommendation-route.dwl` receives `vars.crmRequest` with `action` and `relationship` fields
- Action: script runs
- Expected: mapping table:

  | Action | Relationship | Route |
  |---|---|---|
  | Contact | none | cold_outreach |
  | Contact | open_opportunity | warm_intro |
  | Contact | customer | warm_intro |
  | Contact | owned_and_active | warm_intro |
  | Contact | contact_opted_out | none |
  | Research | any | research_only |
  | Watch | any | none |
  | Skip | any | none |
  | anything else | any | none |

  Returns a single string value (the route).
- Must not: return null; unknown combinations → `"none"`
- Verification: `python3 tests/aria-dwtest.py` — 9 cases covering each row; unknown action → `"none"`
- Priority: Required
- Status: approved

---

### AC-081: Mule writes `Route__c` on every recommendation save
- Seller case: none
- Scenario: `crm-sync` or any flow that writes `ARIA_Recommendation__c` runs
- Action: `recommendation-route.dwl` is called after action and relationship are resolved; result is included in the Salesforce record payload
- Expected: `ARIA_Recommendation__c` record in Salesforce has `Route__c` set to the correct value from AC-080; a re-run with changed relationship updates `Route__c`
- Must not: break existing crm-sync flow; must not overwrite `Route__c` to null if the DWL fails (guard: default to `"none"`)
- Verification: `python3 tests/aria-dwtest.py` passes; `python3 tests/test_mule_graph.py` passes; `recommendation-route.dwl` has a caller in the graph
- Priority: Required
- Status: approved

---

### AC-082: `ariaEvidencePanel` displays Route
- Seller case: Stockwise case 1
- Scenario: `ARIA_Recommendation__c` has `Route__c = "cold_outreach"`
- Action: rep opens the Account record page
- Expected: LWC shows a "Route" row with a human label: `cold_outreach` → "Cold outreach", `warm_intro` → "Warm intro", `inbound_follow_up` → "Inbound follow-up", `research_only` → "Research only", `none` → "—". Row is hidden when `Route__c` is null/blank.
- Must not: show the raw picklist key; must not add a Route row when no recommendation exists
- Verification: LWC Jest test: mock rec with `Route__c = "warm_intro"` → label "Warm intro" rendered; `Route__c = null` → row absent
- Priority: Required
- Status: approved

---

### AC-083: `getLatestRecommendation` Apex query includes `Route__c`
- Seller case: none
- Scenario: `ARIAEvidencePanelController.getLatestRecommendation` SOQL does not select `Route__c`
- Action: SOQL `SELECT` list updated to include `Route__c`
- Expected: the field is returned to the LWC without a separate callout; existing test class still passes
- Must not: change the method signature or caching annotation
- Verification: `ARIAEvidencePanelControllerTest` still passes; field appears in SELECT
- Priority: Required
- Status: approved

---

### AC-084: `ariaQueue` LWC — Apex controller method
- Seller case: Stockwise cases 1–4
- Scenario: `ARIAEvidencePanelController` has no queue method
- Action: `getRepQueue` Apex method added: queries `ARIA_Recommendation__c` WHERE `OwnerId = :userId` OR `Account__r.OwnerId = :userId`, latest recommendation per Account, ordered by action priority (Contact first, then Research, Watch, Skip), `LIMIT 5`
- Expected: returns `List<ARIA_Recommendation__c>` with fields `Id, Account__c, Account__r.Name, Action__c, Route__c, What_Would_Change__c, Run_At__c`; running user sees only their own accounts (WITH USER_MODE)
- Must not: return other users' accounts; expose more than 5 records
- Verification: `ARIAEvidencePanelControllerTest` new test: 6 recs for running user → only 5 returned; order: Contact before Research
- Priority: Required
- Status: approved

---

### AC-085: `ariaQueue` LWC — component and template
- Seller case: Stockwise cases 1–4
- Scenario: rep opens the ARIA App page; no queue component exists
- Action: `ariaQueue` LWC created at `aria-sf/force-app/main/default/lwc/ariaQueue/`
- Expected: renders a list of up to 5 rows; each row shows Account Name (as a navigation link to the Account record), Action label, Route label, and `What_Would_Change__c` as a "changed" hint (truncated to 120 chars). Rows ranked Contact → Research → Watch → Skip. Empty state: "No accounts in your queue." component metadata sets `targets: lightningAppPage`.
- Must not: allow editing from the queue; make Mule callouts; display more than 5 rows
- Verification: LWC Jest: mock 3 records → 3 rows rendered; mock 0 records → empty-state message shown; Account Name link uses `NavigationMixin` with `standard__recordPage`
- Priority: Required
- Status: approved

---

### AC-086: `ariaQueue` LWC — permission set grants read
- Seller case: none
- Scenario: `ARIA_Rep.permissionset-meta.xml` has no `ariaQueue` LWC visibility entry
- Action: `<applicationVisibilities>` entry added for the `ariaQueue` component
- Expected: `sf project deploy start --source-dir aria-sf --target-org aria-dev` exits 0; rep user can see the component on the App page
- Must not: grant edit access
- Verification: deploy exits 0
- Priority: Should
- Status: approved

---

### AC-087: LWC Jest and Apex tests for queue
- Seller case: none
- Scenario: no automated tests exist for `ariaQueue`
- Action: `ariaQueue/__tests__/ariaQueue.test.js` created; `ARIAEvidencePanelControllerTest` extended with `getRepQueue` tests
- Expected: Jest: mock 5 records → 5 rows; mock 0 → empty state; navigation link present. Apex: 6 recs for user → 5 returned; Contact before Research in result order. All tests pass with `npm run test:unit` (Jest) and Apex test run.
- Must not: test implementation details (no mock of private methods)
- Verification: `npm run test:unit` exits 0; Apex tests pass
- Priority: Should
- Status: approved
