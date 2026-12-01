%dw 2.0
output application/java
// Keep both confirmed and contrary findings.
---
(vars.requirementEvidence ++ vars.newFindings) distinctBy ((f) -> [f.requirement,f.verdict,f.source_url])
