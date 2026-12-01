# AC-173 · review legacy buyers

- Scenario: A seller opens or searches a profile missing its buyer description.
- Expected: Prompt for review before live discovery. Reject attempts to save through an editor that discarded buyer intent.
- Must not: Spend provider credits or overwrite a confirmed profile with a list of scoring defaults.
- Verification: Discovery gate regression and review of the shared save and discover flows.
- Priority: Required
- Status: Approved
