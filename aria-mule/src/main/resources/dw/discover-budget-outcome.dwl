%dw 2.0
// The 429 outcome when the Clay budget guard refuses (Clay provider only), else null.
output application/java
---
// Refuse only for Clay, and only when the check said no.
if ((vars.discoverConfig.provider == "clay") and not (vars.budgetCheck.ok default false))
  {ok: false, status: 429, error: "CLAY_BUDGET_EXHAUSTED", message: (vars.budgetCheck.message default "The Clay results budget is used up.") as String}
// Otherwise go on.
else null
