%dw 2.0
output application/java
// Reuse distinct provider pages across attempts.
---
(vars.evidencePages ++ vars.newEvidence) distinctBy $.url
