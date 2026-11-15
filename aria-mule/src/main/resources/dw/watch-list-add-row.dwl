%dw 2.0
// 0.9.0 Monitor: add one watchlist entry (vars.watchEntry, may be null) to the running list (vars.watchRows).
output application/java
---
// Skip unreadable entries.
(vars.watchRows default []) ++ (if (vars.watchEntry != null) [vars.watchEntry] else [])
