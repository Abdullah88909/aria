# Role fallback and seller company signature

Goal: keep the existing draft flow usable without Apollo contacts and sign with the seller's company.
In scope: automatic role greeting after failed/empty lookup, required company name in ICP setup, profile storage and draft sign-off.
Out of scope: new discovery providers, sending, email enrichment, changed CRM contracts.
Approval: Abdullah replaced the manual-recipient proposal with this behavior and said “go” on 2026-12-02.

### AC-196: Draft for the selected role when lookup fails
- Seller case: none (outreach demo).
- Scenario: A selected role returns a provider error or no confirmed people.
- Action: Draft with a valid seller description and company name.
- Expected: The existing draft endpoint runs without another contact lookup. Greeting is “Dear {selected role},”. A selected Apollo contact retains their personalized greeting. Multiple matches still require a choice.
- Must not: Invent a person, show a manual-name field, or send email.
- Verification: synthetic recipient browser regression covering errors, empty matches and existing selection.
- Priority: Required
- Status: approved

### AC-197: Save seller company with the profile
- Seller case: none (outreach demo).
- Scenario: Create or edit an ICP in the web setup flow.
- Action: Enter “Your company name”, generate and save the profile, then reload it.
- Expected: Blank names block generation/save; a trimmed name of 1–100 characters is saved as seller_company and restored when loading that profile. Existing API clients/profiles may omit the field.
- Must not: Infer the seller name from the buyer company or description, or lose the name during validation.
- Verification: DataWeave validation fixtures and synthetic setup browser test.
- Priority: Required
- Status: approved

### AC-198: Use the right company in each draft
- Seller case: none (outreach demo).
- Scenario: Draft for an account using a saved profile or a legacy profile without a company name.
- Action: Open outreach and draft; for legacy profiles supply the company name in draft settings.
- Expected: Load the saved company name; draft ends with that company and contains no sender placeholder. Changing role, profile, selected person or company name invalidates stale draft associations. Copy and existing CRM save use the displayed text.
- Must not: Reuse another profile's signature, invent a sender, or silently send anything.
- Verification: synthetic browser lifecycle and signature-formatting tests.
- Priority: Required
- Status: approved
