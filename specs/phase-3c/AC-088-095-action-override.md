## Phase 3c — Direct action override UI

**Goal:** Let a rep override ARIA's recommended action directly from the Decision panel without going through the evidence correction flow.

**In scope:**
- Four action buttons in ariaEvidencePanel LWC
- Reason form (required text)
- New Apex method `overrideAction` writing `ARIA_Correction__c` and updating `Action__c` + `Route__c`
- Route__c recomputed in Apex from new action + existing Relationship__c

**Out of scope:**
- Changing the evidence-item Correct flow (AC-037/039 — untouched)
- Mule recalling Clay or rerunning the decision model
- Sending notifications after an override

---

### AC-088: Action picker buttons render on the Decision panel
- Seller case: Stockwise case 1
- Scenario: `ARIA_Recommendation__c` exists for the account; `Action__c = 'Contact'`
- Action: Rep opens the Account record page
- Expected: Four buttons labelled "Contact", "Research", "Watch", "Skip" are visible in the ARIA Decision panel below the action badge. The button matching the current action is styled `brand` (highlighted). The other three are styled `neutral`.
- Must not: Alter or remove the existing evidence-item Correct button or corrections ledger
- Verification: LWC Jest test — assert 4 buttons rendered; assert the Contact button has `variant="brand"` when action is Contact
- Priority: Required
- Status: approved

---

### AC-089: Clicking the current action does nothing
- Seller case: none
- Scenario: Current `Action__c = 'Research'`; rep clicks the "Research" button
- Action: Click
- Expected: No form opens; no Apex call is made; no visual change
- Must not: Open the reason form or write any record
- Verification: LWC Jest test — click the active button, assert `overrideAction` Apex mock not called, assert `actionFormOpen` stays false
- Priority: Required
- Status: approved

---

### AC-090: Clicking a different action opens the reason form
- Seller case: Stockwise case 1
- Scenario: Current `Action__c = 'Contact'`; rep clicks "Watch"
- Action: Click
- Expected: A reason form appears with a required text area labelled "Reason (required)" and "Save" / "Cancel" buttons. The chosen action ("Watch") is shown in the form heading: "Override action: Watch".
- Must not: Write any record until Save is clicked
- Verification: LWC Jest test — click a non-active button, assert form heading contains "Watch", assert no Apex call yet
- Priority: Required
- Status: approved

---

### AC-091: Submitting without a reason is blocked
- Seller case: none
- Scenario: Action form open, reason textarea is empty
- Action: Rep clicks Save
- Expected: Toast error "Reason is required before saving an override." — form stays open
- Must not: Call `overrideAction` Apex method
- Verification: LWC Jest test — submit with empty reason, assert Apex mock not called, assert toast variant `error`
- Priority: Required
- Status: approved

---

### AC-092: Successful override writes Correction and updates Recommendation
- Seller case: Stockwise case 1
- Scenario: `Recommendation Id=R1`, `Action__c='Contact'`, `Relationship__c='none'`; rep chooses "Watch", types reason "Too early — no budget signal"
- Action: Rep clicks Save
- Expected: `overrideAction(recommendationId=R1, newAction='Watch', reason='Too early — no budget signal')` is called. Apex inserts one `ARIA_Correction__c` with `Action_Before__c='Contact'`, `Action_After__c='Watch'`, `Reason__c` set, `Corrected_By__c` = running user Id, `Corrected_Evidence_Item__c` = null. Then updates `ARIA_Recommendation__c` with `Action__c='Watch'` and `Route__c='none'`. Returns the new action string. LWC closes the form, refreshes the recommendation wire, fires success toast "Action overridden to Watch."
- Must not: Call `ARIAActionRules.recomputeAfterCorrection`
- Verification: Apex unit test `ARIAEvidencePanelControllerTest.overrideAction_contactToWatch_writesCorrection`; LWC Jest test asserts form closes and wire refresh called
- Priority: Required
- Status: approved

---

### AC-093: Route__c recomputed correctly for all four override targets
- Seller case: none
- Scenario: Existing `Relationship__c = 'none'`; four separate override calls
- Action: `overrideAction` called with newAction = Contact / Research / Watch / Skip
- Expected routes: Contact→cold_outreach, Research→research_only, Watch→none, Skip→none
- Must not: Call Mule or any HTTP callout
- Verification: Apex unit test `ARIAEvidencePanelControllerTest.overrideAction_routeRecomputed`
- Priority: Required
- Status: approved

---

### AC-094: Route recompute respects open_opportunity relationship
- Seller case: none
- Scenario: `Relationship__c = 'open_opportunity'`, rep overrides to Contact
- Action: `overrideAction(newAction='Contact')`
- Expected: `Route__c` updated to `warm_intro`
- Must not: Overwrite any other field on the Recommendation
- Verification: Apex unit test `ARIAEvidencePanelControllerTest.overrideAction_warmIntroRoute`
- Priority: Should
- Status: approved

---

### AC-095: Override rolls back if the Recommendation update fails
- Seller case: none
- Scenario: Correction insert succeeds; Recommendation update throws DML exception
- Action: `overrideAction` called
- Expected: `Database.rollback` called; neither record is written; `AuraHandledException` "Could not save override. Please try again."
- Must not: Leave a dangling Correction record
- Verification: Apex unit test `ARIAEvidencePanelControllerTest.overrideAction_rollbackOnUpdateFailure`
- Priority: Required
- Status: approved
