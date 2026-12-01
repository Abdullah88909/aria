%dw 2.0
output application/java
---
(vars.candidate - "funding_stage") ++ {funding_stage: if (vars.qualification.status == "outside") null else vars.qualification.stage}
