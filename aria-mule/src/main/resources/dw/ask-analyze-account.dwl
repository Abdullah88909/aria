%dw 2.0
output application/java
// The optional account recommendation needs a real score and a consistent account identity.
var fit = vars.pipelineIcpResult
var signals = vars.pipelineSignalsResult
---
(vars.httpStatus default 200) == 200 and fit.score is Number and fit.domain is String
  and (signals == null or signals.domain == fit.domain)
