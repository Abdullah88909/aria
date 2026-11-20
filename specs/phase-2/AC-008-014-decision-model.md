---
phase: 2
area: decision-model
status: approved
approved_by: Abdullah
approved_date: 2026-11-20
---

# Decision model: four readings + six action rules + flip (Phase 2, Items 1–6)

**Goal:** Replace the current 10-label AI verdict with a deterministic DataWeave decision
(Contact / Research / Watch / Skip / Hand to owner) that a rep can inspect, run offline,
and argue with by flipping individual assumptions.

**In scope**
- `aria-mule/src/main/resources/dw/decision-readings.dwl` — compute the four readings from
  ICP score, signals summary, relationship stub, and evidence-against list
- `aria-mule/src/main/resources/dw/decision-action.dwl` — apply the six rules in declared
  order; output action, reason, evidence-against
- `aria-mule/src/main/resources/dw/decision-flip.dwl` — flip one assumption at a time;
  list flips that change the action
- Five anchor-account fixture files in `evals/fixtures/phase-2/` (ICP score object, signals
  summary, relationship stub, evidence-against list — YAML, writeable by the builder,
  not judge-owned)
- DataWeave test cases added to `tests/aria-dwtest.py`

**Out of scope**
- Live Salesforce relationship read (Phase 3)
- Entity and event-date verification, syndication deduplication (later Phase 2)
- Disqualifiers and seller-specific trigger hypotheses (later Phase 2)
- Counterevidence that lowers timing (needs ADR first)
- Changes to `discover.xml`, the HTTP API, or `aria-web`

**Assumptions confirmed**
1. **Relationship fixture:** Phase 2 passes `{type: none|customer|open_opportunity|owned_and_active|opted_out, owner?: string}`
   as a fixture; live Salesforce read is Phase 3.
2. **Fit mapping:** tier A → strong; tier B → mid; tier C or D → weak; `data_coverage < 40` → unknown
   (regardless of tier).
3. **Timing mapping:** `signals_status != "ran"` → unknown; `total_strength >= 6` → hot;
   `total_strength >= 3` → warm; `total_strength > 0` → none; `total_strength == 0` → none.
   ("None" means signals ran but nothing was strong enough to call timing.)
4. **Coverage mapping:** `data_coverage >= 60` → sufficient; `data_coverage < 60` → thin.
   The full "Verified / Needs research / Rejected" criteria split (Part C item 3) is a
   follow-on behaviour.
5. **Evidence-against in Phase 2:** a fixture-supplied array of `{type: string, detail: string}`.
   Entity and event checks (item 4) will populate it in a later behaviour; for now it flows
   through as-is.
6. **Flip scope:** one flip at a time — fit (current → strong), timing (current → hot), each
   evidence-against item removed, relationship (current → none). Only flips that produce a
   different action are reported.

---

### AC-008: Four-readings output structure
- Seller case: Stockwise case 1 (Harbor & Pine Outfitters)
- Scenario: a valid fixture input (ICP score object, signals summary, relationship object,
  evidence-against array) is passed to `decision-readings.dwl`
- Action: the DW expression is evaluated
- Expected: output is an object with five keys: `fit` ∈ {strong, mid, weak, unknown};
  `timing` ∈ {hot, warm, none, unknown}; `coverage` ∈ {sufficient, thin};
  `relationship` ∈ {none, customer, open_opportunity, owned_and_active, opted_out};
  `evidence_against` is an array (may be empty); no extra keys
- Must not: make any external call, read any file outside the DW module, or produce a value
  outside the declared set for any reading
- Verification: `python3 tests/aria-dwtest.py` with a test named
  `decision readings: output structure` exits 0
- Priority: Required
- Status: approved

---

### AC-009: Fit reading maps ICP tier correctly
- Seller case: none (structural)
- Scenario: `decision-readings.dwl` is called with ICP score objects at tier boundaries
- Action: evaluate for tier A (score 80, data_coverage 80), tier B (score 65, data_coverage 80),
  tier C (score 45, data_coverage 80), tier D (score 20, data_coverage 80), and any tier with
  data_coverage 35
- Expected:
  - tier A, data_coverage 80 → `fit: "strong"`
  - tier B, data_coverage 80 → `fit: "mid"`
  - tier C, data_coverage 80 → `fit: "weak"`
  - tier D, data_coverage 80 → `fit: "weak"`
  - any tier, data_coverage 35 → `fit: "unknown"`
- Must not: map tier C to "mid"; map low-coverage tier A to anything other than "unknown"
- Verification: five test cases in `aria-dwtest.py` named
  `decision fit: tier A/B/C/D/unknown` all exit 0
- Priority: Required
- Status: approved

---

### AC-010: Timing reading maps signal strength correctly
- Seller case: Stockwise case 2 (stale signal — signals ran but strength is low)
- Scenario: `decision-readings.dwl` is called with signals summaries at each bucket boundary
- Action: evaluate for total_strength 7 (ran), 4 (ran), 1 (ran), 0 (ran), and
  signals_status "not_configured"
- Expected:
  - total_strength 7, signals_status "ran" → `timing: "hot"`
  - total_strength 4, signals_status "ran" → `timing: "warm"`
  - total_strength 1, signals_status "ran" → `timing: "none"`
  - total_strength 0, signals_status "ran" → `timing: "none"`
  - signals_status "not_configured" → `timing: "unknown"`
- Must not: map a not-configured status to hot, warm, or none
- Verification: five test cases in `aria-dwtest.py` named
  `decision timing: hot/warm/none-weak/none-zero/unknown`
- Priority: Required
- Status: approved

---

### AC-011: Coverage reading maps data_coverage correctly
- Seller case: Stockwise case 3 (entity ambiguity — coverage thin because entity is unresolved)
- Scenario: `decision-readings.dwl` is called with data_coverage values at the boundary
- Action: evaluate for data_coverage 60, 59, 100, 0
- Expected:
  - data_coverage 60 → `coverage: "sufficient"`
  - data_coverage 59 → `coverage: "thin"`
  - data_coverage 100 → `coverage: "sufficient"`
  - data_coverage 0 → `coverage: "thin"`
- Must not: treat data_coverage 59 as sufficient; treat data_coverage 0 as sufficient
- Verification: four test cases in `aria-dwtest.py` named
  `decision coverage: sufficient-60/thin-59/sufficient-100/thin-0`
- Priority: Required
- Status: approved

---

### AC-012: Six action rules apply in declared order and produce correct output
- Seller case: Stockwise cases 1–5
- Scenario: `decision-action.dwl` is called with readings and evidence-against that trigger
  each rule in turn
- Action: evaluate one input set per rule
- Expected (rules 1–6 match A3 exactly; earlier rules take precedence):
  1. `relationship: owned_and_active, owner: "Alice"` (any fit, any timing) →
     action `hand_to_owner`, reason contains "Alice"
  2. `relationship: opted_out` → action `skip`, reason names "opted out";
     separately: `evidence_against: [{type: disqualifier_hit}]` → action `skip`
  3. `coverage: thin` (data_coverage < 60) → action `research`; output includes the single
     most important unknown and the fastest way to resolve it
  4. `fit: strong, timing: hot, coverage: sufficient, evidence_against: []` → action `contact`
  5. `fit: mid, timing: warm, coverage: sufficient, evidence_against: []` → action `watch`;
     output includes what would move it to contact
  6. `fit: weak, timing: none, coverage: thin, evidence_against: []` → action `skip`
- Must not: reach rule 4 without first checking rules 1–3; return an action not in
  {contact, research, watch, skip, hand_to_owner}; apply rule 5 when rule 4's condition is met
- Verification: six test cases in `aria-dwtest.py` named `decision rules: rule-1 through rule-6`
- Priority: Required
- Status: approved

---

### AC-013: "What would change my mind" lists action-changing flips
- Seller case: Stockwise case 1 (Harbor & Pine → contact; franchise correction later moves it
  to research)
- Scenario: `decision-flip.dwl` is called with readings, action, and a flipable assumptions list
- Action: flip each assumption one at a time; recompute the action via `decision-action.dwl`
- Expected:
  - For Harbor & Pine (fit: strong, timing: hot, coverage: sufficient, relationship: none,
    evidence_against: []): flipping `relationship → owned_and_active` produces `hand_to_owner`
    → that flip IS listed
  - Flipping `timing: hot → warm` for the same account produces `watch` → IS listed
  - Flipping `timing: hot → hot` (no-change flip) → NOT listed
  - If no flip changes the action, output is an empty array
  - Each listed item has: `assumption` (string key), `flipped_to` (the value tried),
    `resulting_action`
- Must not: modify the original readings or action; list a flip whose recomputed action equals
  the current action
- Verification: three test cases in `aria-dwtest.py` named
  `decision flip: hand-to-owner flip/timing flip/no-change`
- Priority: Required
- Status: approved

---

### AC-014: All five anchor accounts produce expected actions on fixtures
- Seller case: Stockwise cases 1–5 (A2)
- Scenario: five YAML fixtures in `evals/fixtures/phase-2/` are created, one per anchor
  account; `decision-action.dwl` is run against each
- Action: `python3 tests/aria-dwtest.py` runs all five
- Expected:
  1. Harbor & Pine Outfitters (8 new locations, no entity check yet —
     evidence_against: []) → `contact`
  2. Good-fit chain, 2-year-old repost (evidence_against: [{type: stale_signal}],
     timing: none) → `watch`
  3. Same-name company in another country (evidence_against: [{type: entity_ambiguity}],
     coverage: thin) → `research`
  4. Existing customer owned by another rep (relationship: owned_and_active,
     owner: "rep") → `hand_to_owner`
  5. Strong-fit account with concurrent inbound (concurrent-inbound hold is Phase 5;
     base action) → `contact`
- Must not: return `contact` for account 3 (entity ambiguity routes to research before
  rule 4 is reached); return `skip` for account 1 or 5
- Verification: `python3 tests/aria-dwtest.py` exits 0; all five produce the expected action;
  output includes a reason string for every result
- Priority: Required
- Status: approved
