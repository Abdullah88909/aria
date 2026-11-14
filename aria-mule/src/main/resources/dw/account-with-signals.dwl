%dw 2.0
// Put the detected signals into the shared account context (fills the "signals" slot left by module 1).
output application/java
---
// The account context with signals = {signals, summary}.
(vars.account - "signals") ++ {signals: vars.signalResult}
