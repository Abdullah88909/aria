%dw 2.0
// The new budget counter (vars.budgetNext) as compact JSON text, for the Object Store.
output text/plain
---
write(vars.budgetNext default {}, "application/json", {indent: false})
