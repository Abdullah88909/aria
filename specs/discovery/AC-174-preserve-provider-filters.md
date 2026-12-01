# AC-174 · preserve provider filters

- Scenario: A search has no requested industry, or Clay rejects the spelling of an explicit industry.
- Expected: Omit unused industry filters. Apply a case-equivalent provider suggestion when available, preserving all other requirements. Keep requirements for verification when search cannot express them.
- Must not: Use legacy scoring keywords as provider filters or silently substitute a different industry.
- Verification: Clay correction, legacy query and qualification fixtures.
- Priority: Required
- Status: Approved
