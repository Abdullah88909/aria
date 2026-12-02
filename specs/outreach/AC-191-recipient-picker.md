# Outreach recipient selection

Goal: choose a real matching person before drafting a personalized email.

In scope: an additive read-only contacts endpoint, bounded Apollo search, recipient selection and styled pickers.
Out of scope: email enrichment, sending, Salesforce recipient approval changes.
Assumptions: use the name Apollo supplies; masked surnames are never reconstructed. At most 25 results are shown and any additional matches are disclosed. Tests use synthetic contacts, without live provider credits.

### AC-191: Role lookup
- Seller case: none (named outreach recipient).
- Scenario: A company is open and a role is selected.
- Action: Choose a standard role or finish typing a custom role.
- Expected: ARIA searches Apollo for that company and role, verifies the returned employer, and shows names and actual titles.
- Must not: Use a former employee or an unrelated role.
- Verification: offline DataWeave recipient fixtures and browser interaction tests.
- Priority: Required
- Status: approved by Abdullah on 2026-12-02.

### AC-192: Choose a person
- Seller case: none (named outreach recipient).
- Scenario: Apollo returns one or several matching contacts.
- Action: Complete the lookup.
- Expected: One contact is selected automatically; several require a choice. No matches and provider errors have distinct messages.
- Must not: Invent a name, silently choose among several people, or reveal an email address.
- Verification: offline DataWeave recipient fixtures and browser interaction tests.
- Priority: Required
- Status: approved by Abdullah on 2026-12-02.

### AC-193: Personalized draft
- Seller case: none (named outreach recipient).
- Scenario: A matching person is selected.
- Action: Draft an email.
- Expected: The recipient line shows their available name and title; the greeting uses their first name with no first_name placeholder.
- Must not: Change sending authorization or send an email.
- Verification: offline DataWeave recipient fixtures and browser interaction tests.
- Priority: Required
- Status: approved by Abdullah on 2026-12-02.

### AC-194: Reset stale selections
- Seller case: none (named outreach recipient).
- Scenario: An existing lookup or draft belongs to a previous selection.
- Action: Change company, profile, role, person, or demo mode.
- Expected: Old recipient/draft associations clear and late responses cannot restore them.
- Must not: Reuse a previous company’s recipient or save a stale draft.
- Verification: offline DataWeave recipient fixtures and browser interaction tests.
- Priority: Required
- Status: approved by Abdullah on 2026-12-02.

### AC-195: Consistent pickers
- Seller case: none (named outreach recipient).
- Scenario: The outreach role and account correction action controls are shown.
- Action: Use mouse or keyboard to choose an option.
- Expected: Both use the existing ChoicePicker styling and keyboard behavior.
- Must not: Leave either native select in these views.
- Verification: offline DataWeave recipient fixtures and browser interaction tests.
- Priority: Required
- Status: approved by Abdullah on 2026-12-02.

## Risks and rollback

| Risk | Mitigation |
|---|---|
| Apollo cost or downtime | Debounce custom roles, cache lookups in the mounted composer, explicit retry, no email enrichment. |
| Wrong person | Match current employer and requested title; show actual title and source. |
| Stale async response | Invalidate request generations on selection changes and unmount. |
| New route regression | Additive authenticated route, no writes; revert this release to restore role-only drafting. |
