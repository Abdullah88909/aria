# Phase 7 — Salesforce Reports (AC-141–145)

**Goal:** A manager can open one report folder in Salesforce and see: how many distinct
accounts moved through the funnel, which signal families are driving actions, and how long
inbound requests wait for a response. Salesforce Reports first — no Tableau until Phase 8.

**In scope:** Report folder metadata; 4 Salesforce Reports deployed to aria-dev; report
definitions as `.report` metadata files in `aria-sf/`.

**Out of scope:** Tableau (Phase 8 demo); dashboards; scheduled report emails; reports on
Outreach delivery rates.

**Assumptions — confirmed 2026-11-24:**
1. Reports deployed as Salesforce metadata (`.report` XML files) via `sf project deploy`.
2. Report folder named `ARIA_Reports` owned by the running user's profile.
3. All 4 reports use `ARIA_Recommendation__c` or `ARIA_Inbound_Request__c` as primary object.
4. "Distinct accounts" = unique `Account__c` lookup values on `ARIA_Recommendation__c`.

---

### AC-141: ARIA_Reports folder deployed to aria-dev
- Seller case: None (infrastructure)
- Scenario: `aria-sf/force-app/main/default/` contains no report metadata today
- Action: `sf project deploy validate --target-org aria-dev`
- Expected: A `reportFolders/` directory added containing `ARIA_Reports.reportFolder` metadata; folder deploys successfully and is visible in Salesforce Reports tab
- Must not: Deploy into the default "Public Reports" folder; require manual folder creation in the org
- Verification: `sf project deploy validate --target-org aria-dev` exits 0; folder metadata file present in repo
- Priority: Required
- Status: approved

---

### AC-142: Outbound funnel report — distinct accounts by action
- Seller case: All 5
- Scenario: `ARIA_Recommendation__c` has records for multiple accounts, some appearing more than once (multiple runs)
- Action: Manager opens the funnel report
- Expected: Report shows count of distinct `Account__c` values grouped by `Action__c` (Contact / Research / Watch / Skip / Hand to owner). Columns: Action, Distinct Accounts, % of Total. Filtered to `Run_At__c` in last 90 days.
- Must not: Double-count the same account across multiple recommendation records; include records older than 90 days by default
- Verification: Report metadata file `ARIA_Outbound_Funnel.report` present in repo; `sf project deploy validate --target-org aria-dev` exits 0
- Priority: Required
- Status: approved

---

### AC-143: Signal-family performance report — counts and rates
- Seller case: Case 2 (Stockwise — signals driving Contact)
- Scenario: `ARIA_Evidence_Item__c` records linked to `ARIA_Recommendation__c` with signal type tags
- Action: Manager opens the signal performance report
- Expected: Report shows for each signal family (news_mentions, funding, hiring_surge, tech, location_expansion, leadership_change): count of accounts where signal detected, count where signal contributed to a Contact action, conversion rate (Contact / detected). Filtered to last 90 days.
- Must not: Show signal families with zero detections; mix evidence-against items with positive signals
- Verification: Report metadata file `ARIA_Signal_Performance.report` present; `sf project deploy validate --target-org aria-dev` exits 0
- Priority: Required
- Status: approved

---

### AC-144: Inbound response time report
- Seller case: Case 4 (Stockwise — inbound during outbound)
- Scenario: `ARIA_Inbound_Request__c` records with `Created_At__c` and `First_Response_At__c` fields
- Action: Manager opens the inbound response time report
- Expected: Report shows each inbound request with: Account name, Created date, First response date, Response time in hours (calculated field), Status. Sorted by response time descending. Filtered to last 90 days. Unanswered requests shown at top with response time blank.
- Must not: Exclude unanswered requests; show response time in seconds
- Verification: Report metadata file `ARIA_Inbound_Response_Times.report` present; `sf project deploy validate --target-org aria-dev` exits 0
- Priority: Required
- Status: approved

---

### AC-145: Account drill-down report
- Seller case: Case 1 (Stockwise sync)
- Scenario: Manager filters drill-down report by account name
- Action: Report runs with account name filter applied
- Expected: Report shows all `ARIA_Recommendation__c` records for the filtered account. Columns: Run date, Action, Fit, Timing, Evidence Coverage, Relationship, Why Moved (`ARIA_Why_Moved__c` truncated to 80 chars), Trace ID (8 chars). Sorted by `Run_At__c` descending.
- Must not: Show records for other accounts when filtered; expose full 36-char trace ID
- Verification: Report metadata file `ARIA_Account_Drilldown.report` present; `sf project deploy validate --target-org aria-dev` exits 0
- Priority: Should
- Status: approved
