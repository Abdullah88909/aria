# Readable evidence and recommendation reasons
User requested clearer account sections, readable score reasons, and explanations tied to each recommended action. This refines the approved results cleanup; no scoring changes.

### AC-205: Action reasons
- Scenario: A company has Contact, Research, Watch or Skip recommendation.
- Action: View shortlist or account.
- Expected: Label reads Why contact, What needs research, Why watch or Why skip and displays the recorded action reason. Saved corrections take precedence. Missing reasons are stated explicitly.
- Must not: Substitute timing evidence for the action reason or invent a reason.
- Verification: Type checks, formatter fixtures and browser rendering.
- Priority: Required
- Status: approved

### AC-206: Score explanations
- Scenario: Criterion names or rule output use internal labels.
- Action: View score details or Customer fit.
- Expected: Names use spaces and capitalization; matched, missing-data and employee-band rule output receive plain-language wording. Unknown reasons remain unchanged. Customer fit is the single account breakdown.
- Must not: Alter points, conflate missing data with mismatch, or change unknown reasons.
- Verification: Formatter fixtures and type checks.
- Priority: Required
- Status: approved

### AC-207: Signal readability
- Scenario: A signal has evidence and an interpretation.
- Action: Open signal.
- Expected: Compact readable text separates What we found from Possible relevance, with date/source and assessment details. Known hiring-page boilerplate gets a short factual summary and expandable original evidence.
- Must not: Discard original evidence or present interpretation as proof of purchase intent.
- Verification: Formatter fixtures and browser rendering.
- Priority: Required
- Status: approved
