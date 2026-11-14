%dw 2.0
// The account context the signal rules read, built from the provider row (no extra Clay lookup, so no extra Clay results).
output application/java
---
{
  // The company's domain.
  domain: vars.candidate.domain,
  // The lookup "worked" (the provider already returned this company).
  ok: true,
  // Not from the account cache.
  cached: false,
  // The provider row as the company profile.
  profile: vars.candidate,
  // No error.
  error: null,
  // No quota facts here.
  quota: null,
  // Signals get added by aria-signals-for-account.
  signals: null
}
