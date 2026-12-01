%dw 2.0
output application/java
---
do {
  var c = vars.candidate
  var facts = (vars.stageRecord.facts default {}) filterObject ((v) -> v != null)
  var host = (((lower(trim(vars.stageRecord.verified_domain default "")) replace /^https?:\/\// with "") replace /^www\./ with "") replace /[\/?#:].*$/ with "")
  ---
  if (host != c.domain) c else (c filterObject ((v,k) -> facts[(k as String)] == null)) ++ facts
}
