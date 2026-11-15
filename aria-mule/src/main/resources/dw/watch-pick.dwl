%dw 2.0
// 0.9.0 Monitor: which watched accounts to check in this run: the ones checked longest ago first (never-checked first), at most monitor.maxPerRun.
// Keeps web-search and company-data use small and predictable.
output application/java
// Bring in "try" and "take".
import try from dw::Runtime
import take from dw::core::Arrays
// The cap (1-10, default 5).
var cap = do { var n = try(() -> (p('monitor.maxPerRun') default "5") as Number).result default 5 --- max([1, min([10, floor(n)]) default 5]) default 5 }
---
take((vars.watchRows default []) orderBy ((e) -> (e.last.checked_at default "") as String), cap)
