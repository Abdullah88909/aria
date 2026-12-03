# Full scene and repeated-search reuse
Approved user request: show the full scene and cache repeated identical ICP searches.
Scope: browser presentation and credit-saving reuse. No scoring or provider changes.

### AC-202: Full illustration
- Scenario: Desktop or mobile hero.
- Action: View scene.
- Expected: Skyline uses contain and bottom alignment so the complete artwork remains visible.
- Must not: Alter animation controls.
- Verification: CSS inspection and browser rendering.
- Priority: Required
- Status: approved

### AC-203: Repeated searches
- Scenario: A successful nonempty discovery was completed within one hour in the same browser.
- Action: Search with the same current saved profile content, sample mode, limit, region, employee and tier filters.
- Expected: Reuse the saved result without a discovery call; read current profile before reuse; show saved time and no-new-search-credits notice. Profile edits and changed filters miss the cache. Keep at most ten entries.
- Must not: Cache errors or unavailable/empty results, or treat old results as fresh research.
- Verification: Mocked browser request counts for repeat, edit, expiry and filter changes.
- Priority: Required
- Status: approved

### AC-204: Retry and unavailable storage
- Scenario: Browser cache exists or storage fails.
- Action: Check again or submit search.
- Expected: Check again bypasses browser reuse (backend cache may still apply); unavailable storage falls back to normal discovery. In-flight duplicate clicks do not submit twice.
- Must not: Change backend cache guarantees or promise zero credits for fresh research.
- Verification: Mocked browser checks.
- Priority: Required
- Status: approved
