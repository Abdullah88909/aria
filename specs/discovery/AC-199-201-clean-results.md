# Clean results layout
Approved by Abdullah via “do it” after the visual mockup. UI only; scoring, provider calls and recommendations unchanged.

### AC-199: Results summary
- Scenario: A discovery result is available.
- Action: View results.
- Expected: Shortlisted count and reviewed count lead; search strategy, provider, exclusions and ranking explanations are in Search details. A shortfall remains visible and zero results opens details.
- Must not: Hide errors or alter counts.
- Verification: Web type check and UI inspection.
- Priority: Required
- Status: approved

### AC-200: Readable company cards
- Scenario: Companies are shortlisted.
- Action: View a card and expand its breakdown.
- Expected: Name, profile-fit score, action, Why it fits and Why now appear first. Breakdown uses readable labels, actual points and recorded reasons, with available sources. Navigation is separate from the disclosure.
- Must not: Invent evidence, change scoring, or label missing data a mismatch.
- Verification: Web type check and UI inspection.
- Priority: Required
- Status: approved

### AC-201: Account summary
- Scenario: View an account.
- Action: Inspect its recommendation.
- Expected: Give feedback and Refresh research replace technical action labels; score breakdown is expandable; timing is labelled Why now.
- Must not: Change feedback or refresh behavior.
- Verification: Web type check and UI inspection.
- Priority: Required
- Status: approved
