## Goal

Two cosmetic fixes: colored action badges in ariaQueue LWC; outdated comment in aria-web home page.

### AC-159: ariaQueue action badges are color-coded by action value
- Seller case: none
- Scenario: rep opens "My ARIA Queue"; rows have Contact, Watch, Skip, Research actions
- Action: LWC renders each row
- Expected: Contact → `slds-badge slds-theme_success`; Watch → `slds-badge slds-theme_warning`; Skip → `slds-badge slds-theme_error`; Research → `slds-badge slds-theme_shade`; unknown → `slds-badge`
- Must not: change badge text or any other row field
- Verification: ACTION_BADGE_CLASS present in ariaQueue.js; badge span uses {row.actionBadgeClass}; typecheck passes
- Priority: Required
- Status: approved

### AC-160: aria-web home page comment reflects actual state
- Seller case: none
- Scenario: page.tsx opens with "planned, not live yet" comment
- Action: update comment
- Expected: comment describes the actual behavior — calls /api/companies/discover, shows ComingSoon only when result.available===false
- Must not: change any runtime code
- Verification: no "planned" or "not live" in opening comment; typecheck passes
- Priority: Could
- Status: approved
