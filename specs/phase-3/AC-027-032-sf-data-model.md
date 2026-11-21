---
phase: 3
area: salesforce-data-model
status: approved
approved_by: Abdullah
approved_date: 2026-11-21
---

# Salesforce custom objects and permission set (Phase 3)

**Goal:** Create the Salesforce data model that holds ARIA's decisions, evidence, and
corrections as first-class CRM objects, replacing the current Account-write + Task pattern.
Everything else in Phase 3 (LWC, queue, Mule integration) sits on this schema.

**In scope:**
- `aria-sf/` SFDX project scaffold (sfdx-project.json, scratch-def)
- Three custom objects: `ARIA_Recommendation__c`, `ARIA_Evidence_Item__c`, `ARIA_Correction__c`
- `ARIA_Rep` permission set granting CRUD on all three
- Apex tests for required-field enforcement and permission set coverage
- Deploy validate gate against `aria-dev`

**Out of scope (separate `/aria-spec` calls):**
- LWC evidence panel and assumption ledger on the Account page
- Monday queue LWC
- MuleSoft writes to the new objects
- Outreach Draft, Approval, Delivery Attempt objects (Phase 4)
- Inbound Request object (Phase 5)

**Risk table:**

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Field type locked once data exists | Medium | High | Validate field choices against Phase 4–5 requirements before first deploy; use scratch org first |
| Permission set too broad | Low | High | AC-031 Apex test asserts no ModifyAllData or ViewAllData on the perm set |
| Object API names conflict with managed package | Low | Medium | Names prefixed `ARIA_`; check with `sf package list` before deploy |

---

### AC-027: aria-sf/ SFDX project scaffolding

- **Seller case:** none
- **Scenario:** no `aria-sf/` directory exists in the repo
- **Action:** create `aria-sf/` as a valid SFDX project — `sfdx-project.json`, scratch-def
  pointing at `aria-dev`, `force-app/main/default/` directory structure for objects and classes
- **Expected:** `cd aria-sf && sf project deploy validate --target-org aria-dev` exits 0
  against an empty metadata set; `sfdx-project.json` lists `force-app` as the default package
  directory
- **Must not:** modify `aria-mule/`, `aria-web/`, or any existing gate file; deploy to any
  org other than `aria-dev` or a scratch org
- **Verification:** `cd aria-sf && sf project deploy validate --target-org aria-dev` exits 0
- **Priority:** Required
- **Status:** approved

---

### AC-028: ARIA_Recommendation__c custom object

- **Seller case:** Stockwise case 1 (Harbor & Pine — Contact then Research after franchise
  correction)
- **Scenario:** `aria-sf/` scaffold exists; no ARIA custom objects in `aria-dev`
- **Action:** deploy `ARIA_Recommendation__c` to `aria-dev` with these fields:
  `Account__c` (Lookup to Account, required),
  `Run_Id__c` (Text 32, External ID, Unique),
  `Run_At__c` (DateTime),
  `Fit__c` (Picklist: `strong`/`mid`/`weak`/`unknown`),
  `Timing__c` (Picklist: `hot`/`warm`/`none`/`unknown`),
  `Evidence_Coverage__c` (Picklist: `sufficient`/`thin`/`unknown`),
  `Relationship__c` (Picklist: `none`/`customer`/`open_opportunity`/`owned_active`/`opted_out`),
  `Action__c` (Picklist: `Contact`/`Research`/`Watch`/`Skip`/`Hand_to_owner`),
  `What_Would_Change__c` (LongTextArea 32768)
- **Expected:** object and all fields visible in `aria-dev` after deploy; Apex test inserts
  one record linked to an Account and reads all fields back without error
- **Must not:** create or alter standard Account fields; deploy object with more or fewer than
  these nine fields in the first version
- **Verification:** `sf project deploy validate --target-org aria-dev` exits 0;
  `ARIADataModelTest.testRecommendationInsert` passes
- **Priority:** Required
- **Status:** approved

---

### AC-029: ARIA_Evidence_Item__c custom object

- **Seller case:** Stockwise case 1 (the "8 new locations" fact is the first evidence item)
- **Scenario:** `ARIA_Recommendation__c` deployed to `aria-dev`
- **Action:** deploy `ARIA_Evidence_Item__c` with fields:
  `Recommendation__c` (Master-Detail to `ARIA_Recommendation__c`, required — cascade delete),
  `Item_Type__c` (Picklist: `fact`/`inference`),
  `Entity__c` (Text 255),
  `Event_Date__c` (Date),
  `Publication_Date__c` (Date),
  `Source_URL__c` (URL),
  `Passage__c` (LongTextArea 32768),
  `Extraction_Method__c` (Picklist: `ai`/`rep`/`rule`),
  `Verification_Status__c` (Picklist: `verified`/`unverified`/`failed`/`unknown`),
  `Supplied_By__c` (Picklist: `source`/`ai`/`rep`)
- **Expected:** an Evidence Item cannot be inserted without a parent `Recommendation__c`;
  Apex test confirms `DmlException` on orphan insert; deleting the parent Recommendation
  cascades and removes the child
- **Must not:** allow an Evidence Item without a parent; expose `Passage__c` content in
  list views by default
- **Verification:** `ARIADataModelTest.testEvidenceItemRequiresParent` passes;
  `ARIADataModelTest.testCascadeDelete` confirms no orphan Evidence Items after Recommendation
  deletion
- **Priority:** Required
- **Status:** approved

---

### AC-030: ARIA_Correction__c custom object

- **Seller case:** Stockwise case 1 (rep corrects "8 locations = franchises" → flips Contact
  to Research)
- **Scenario:** `ARIA_Recommendation__c` deployed to `aria-dev`
- **Action:** deploy `ARIA_Correction__c` with fields:
  `Recommendation__c` (Master-Detail to `ARIA_Recommendation__c`, required),
  `Corrected_Evidence_Item__c` (Lookup to `ARIA_Evidence_Item__c`, nullable),
  `Reason__c` (LongTextArea 32768, required),
  `Corrected_By__c` (Lookup to User, required),
  `Corrected_At__c` (DateTime, required),
  `Action_Before__c` (Picklist: `Contact`/`Research`/`Watch`/`Skip`/`Hand_to_owner`),
  `Action_After__c` (Picklist: `Contact`/`Research`/`Watch`/`Skip`/`Hand_to_owner`)
- **Expected:** insert without `Recommendation__c` or `Reason__c` raises `DmlException`;
  insert without `Corrected_Evidence_Item__c` succeeds (nullable); `Action_Before__c` and
  `Action_After__c` accept the same picklist values as `ARIA_Recommendation__c.Action__c`
- **Must not:** allow a Correction without a Recommendation__c or without a Reason__c; store
  the correction as an edit to the original Recommendation (before/after must both be readable)
- **Verification:** `ARIADataModelTest.testCorrectionRequiredFields` passes;
  `ARIADataModelTest.testCorrectionNullableEvidenceItem` passes
- **Priority:** Required
- **Status:** approved

---

### AC-031: ARIA_Rep permission set

- **Seller case:** none
- **Scenario:** all three custom objects deployed to `aria-dev`
- **Action:** deploy permission set `ARIA_Rep` granting: Create, Read, Edit, Delete on
  `ARIA_Recommendation__c`, `ARIA_Evidence_Item__c`, `ARIA_Correction__c`; Read on standard
  Account; no system permissions beyond those
- **Expected:** a user assigned `ARIA_Rep` can insert, query, update, and delete records on
  all three objects; the same user cannot insert or update an Account; querying `PermissionSet`
  where `Name = 'ARIA_Rep'` returns exactly one row; `PermissionsModifyAllData` and
  `PermissionsViewAllData` are both `false`
- **Must not:** grant `ModifyAllData`, `ViewAllData`, `ManageUsers`, or any profile-level
  admin permission; grant Create, Edit, or Delete on Account or any other standard object
- **Verification:** `ARIARepPermSetTest.testRepCanCRUDCustomObjects` passes;
  `ARIARepPermSetTest.testRepCannotEditAccount` passes;
  `ARIARepPermSetTest.testNoAdminPerms` passes;
  `sf project deploy validate --target-org aria-dev` exits 0
- **Priority:** Required
- **Status:** approved

---

### AC-032 (Rollback): Custom objects removable when empty

- **Seller case:** none
- **Scenario:** all three objects deployed to `aria-dev` with no data records
- **Action:** run `sf project deploy start --destructive-changes destructiveChanges.xml
  --target-org aria-dev` with a manifest listing all three objects
- **Expected:** all three objects removed from `aria-dev` without error; a subsequent
  `sf data query --query "SELECT Id FROM ARIA_Recommendation__c LIMIT 1" --target-org aria-dev`
  returns `INVALID_TYPE`
- **Must not:** affect standard objects, the `ARIA_Rep` permission set, or any other installed
  metadata during deletion
- **Verification:** command exits 0; follow-up query returns `INVALID_TYPE`
- **Priority:** Could (run only if the data model needs to be revised during Phase 3)
- **Status:** approved

---

## Assumptions confirmed before build

1. `aria-dev` Salesforce org exists and is accessible via `sf` with alias `aria-dev`.
2. Dev Hub is configured if scratch org creation is preferred over deploying directly to
   `aria-dev`.
3. No existing `ARIA_*` custom objects in `aria-dev` from a prior experiment.
4. `Run_Id__c` on `ARIA_Recommendation__c` is a MuleSoft correlation ID (UUID format);
   uniqueness is scoped to this org only.
5. `Relationship__c` value `owned_active` means "actively owned by another rep in the same
   team"; Contact-level opt-out sets `Relationship__c` to `opted_out`.
6. Apex test classes use `@TestSetup` and `WITH SECURITY_ENFORCED` on all SOQL, with ≥ 90%
   coverage on new classes.
