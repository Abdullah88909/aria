## Goal

Fix the same-score bug: every company receiving an identical decision regardless of its actual ICP and signals data.

**In scope**
- Explicit error propagation when upstream ICP or signals data is missing/null (`crm-recommendation.dwl`, `crm.xml`)
- Relationship type alignment: `decision-action.dwl` uses `"opted_out"`; `crm-relationship.dwl` returned `"contact_opted_out"`; `crm-recommendation.dwl` checked `"contact_opted_out"` — all three now agree on `"opted_out"`
- DW test fixtures proving each fix

**Out of scope**
- Changing the six decision rules themselves
- UI changes
- Exa or Apollo wiring (separate AC set)

---

### AC-149: Missing ICP data surfaces an error, not a silent weak score
- Seller case: none (infrastructure)
- Scenario: `crm.xml` calls `aria-tool-icp-score`; the call returns a payload with `found: false` or `data_coverage: 0` because Clay returned no data for the domain
- Action: `crm-recommendation.dwl` receives `vars.briefFit` with `data_coverage: 0` or `vars.briefFit` absent
- Expected: `crm-recommendation.dwl` sets `Fit__c: "unknown"` AND emits a top-level `scoring_data_missing: true` key; `crm.xml` reads that key and skips the `ARIA_Recommendation__c` write, logging `WARN "ARIA skipping recommendation — scoring data missing"` with the `correlation_id`
- Must not: write an `ARIA_Recommendation__c` record with `Fit__c: "unknown"` and `Timing__c: "unknown"` — a phantom "Research" recommendation that looks real but has no data behind it
- Verification: `aria-dwtest.py` fixture — `rec(briefFit=None, ...)` → result includes `scoring_data_missing: True`; a second fixture — `rec(briefFit={'data_coverage': 0, 'tier': 'D'}, ...)` → also sets `scoring_data_missing: True`
- Priority: Required
- Status: approved

---

### AC-150: Signals API failure is visible in the recommendation, not silent `timing=unknown`
- Seller case: none (infrastructure)
- Scenario: `aria-tool-buying-signals` returns a payload where `clay_error` is set (Clay API failure) or `signals` is an empty list
- Action: `crm-recommendation.dwl` receives `vars.briefTiming` with `clay_error` present or `signals: []`
- Expected: `Timing__c` is set to `"unknown"`; `scoring_data_missing: true` is set in the output; the `crm.xml` skip logic from AC-149 covers this case — no phantom Recommendation is written
- Must not: write an `ARIA_Recommendation__c` record where both `Fit__c` and `Timing__c` are `"unknown"` without the caller knowing data was absent
- Verification: `aria-dwtest.py` fixture — `rec(briefFit=valid_A_tier, briefTiming={'clay_error': 'timeout', 'signals': []}, ...)` → result includes `scoring_data_missing: True`
- Priority: Required
- Status: approved

---

### AC-151: Opted-out relationship type is consistent across all three DW files
- Seller case: Stockwise case 1 (a Contact on the account has `HasOptedOutOfEmail = true`)
- Scenario: `crm-relationship.dwl` reads Salesforce contacts; one has `HasOptedOutOfEmail = true`
- Action: the value flows through `crm-relationship.dwl` → `crm-recommendation.dwl` → `decide()`; separately, the same value is used in `decision-action.dwl` for standalone testing
- Expected: `crm-relationship.dwl` returns `{"type": "opted_out"}`; `crm-recommendation.dwl`'s `decide()` checks `rel2 == "opted_out"` → returns `"skip"`; `decision-action.dwl` already checks `"opted_out"` (no change needed there)
- Must not: `crm-recommendation.dwl` checking `"contact_opted_out"` while `crm-relationship.dwl` returns `"opted_out"` — the opted-out Skip rule silently fails to fire
- Verification: `aria-dwtest.py` fixture — `crm-relationship.dwl` with `crmContacts=[{'HasOptedOutOfEmail': True}]` → `type == "opted_out"`; existing crm-recommendation test `rec_optout` updated to pass `{'type': 'opted_out'}` → `Action__c == 'Skip'`
- Priority: Required
- Status: approved

---

### AC-152: Two companies with different ICP tiers produce different actions
- Seller case: Harbor & Pine (Stockwise case 1) vs Bayline Goods (case 5)
- Scenario: `crm-recommendation.dwl` called twice with real complete data — tier-A with `data_coverage: 70`, `total_strength: 7`; tier-D with `data_coverage: 70`, `total_strength: 0`
- Action: both `rec()` calls run with `clay_error: null` and non-empty `signals`
- Expected: tier-A hot → `Action__c: "Contact"`; tier-D no-timing → `Action__c: "Skip"`; the two results differ
- Must not: both return the same `Action__c` value
- Verification: `aria-dwtest.py` — `assert rec_a['Action__c'] != rec_d['Action__c']`; regression guard against same-score bug
- Priority: Required
- Status: approved
