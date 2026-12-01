# Evidence in the seller’s workflow

Approved for this release. Applies to all seller profiles.

| Criterion | Scenario and action | Expected result | Regression |
|---|---|---|---|
| AC-176 | Inspect a detected signal for two different seller offers. | Show the actual observation, source and available date. Associate a buyer preference only when the cited evidence supports it. A generic job listing alone establishes no hiring surge. | Discovery evidence attribution fixtures |
| AC-177 | Compare accounts with equal ICP fit. | Show the timing evidence and ordering rule. Source-backed seller priorities break fit ties before generic activity. Use domain order as the final tie-breaker. | Rank ties and rejected evidence fixtures |
| AC-178 | Inspect an unverified company or missing signal data. | Show which check failed or was skipped. Preserve a previously recorded score and distinguish an empty result from an unavailable lookup. | Browser discovery and account checks |
| AC-179 | Open an account from discovery and continue to chat or draft outreach. | Use the saved assessment for the account explanation. Identify fresh outreach research and its citations. Missing contacts must not be treated as verified people. | Account-to-chat context and outreach fixtures |
