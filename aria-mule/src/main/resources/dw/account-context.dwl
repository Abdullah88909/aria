%dw 2.0
// Build the shared "account context" for one domain: the Clay profile plus lookup facts.
// Every feature reads this same object: company_research, icp_score, the ICP batch route, and later Buying Signals (module 2).
output application/java
// True if the Clay lookup worked (no failure reason).
var ok = vars.clayError == null
---
{
  // The checked domain this context is about.
  domain: vars.lookupDomain,
  // Did the lookup work?
  ok: ok,
  // True if the profile came from ARIA's 1-hour cache (no Clay credit used).
  cached: vars.accountCached default false,
  // The normalized company profile (found: true/false ...), or null if the lookup failed.
  profile: if (ok) vars.profile else null,
  // Why it failed, or null: code for callers, short reason, and Clay's status number.
  error: if (ok) null else {
    // Error code: quota used up, skipped for time, or a general Clay failure.
    code: if (vars.clayError == "quota_exceeded") "CLAY_QUOTA_EXCEEDED" else if (vars.clayError == "time_budget") "SKIPPED_TIME_BUDGET" else "CLAY_FAILED",
    // Short reason such as timeout, unreachable, provider_error, bad_reply.
    reason: vars.clayError,
    // Clay's HTTP status number, or null.
    status: vars.clayStatus default null
  },
  // Clay's quota counters from this lookup (null when cached or failed).
  quota: vars.clayQuota default null,
  // Reserved for module 2 (Buying Signals): signals will be added here for the same account.
  signals: null
}
