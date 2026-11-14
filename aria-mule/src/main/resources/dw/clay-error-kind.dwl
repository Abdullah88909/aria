%dw 2.0
// Inside an HTTP error handler: "timeout" for a slow reply, "unreachable" for anything else (connection problems).
output application/java
---
if ((error.errorType.identifier default "") == "TIMEOUT") "timeout" else "unreachable"
