%dw 2.0
// The outcome for an unexpected error inside discover (used in error handlers). Safe facts only.
output application/java
---
{
  // Failed.
  ok: false,
  // HTTP 500.
  status: 500,
  // ARIA's code.
  error: "INTERNAL_ERROR",
  // Message with the step and error type (no data).
  message: "Discovery failed unexpectedly at step " ++ ((vars.step default "unknown") as String) ++ " (" ++ ((error.errorType.namespace default "?") as String) ++ ":" ++ ((error.errorType.identifier default "?") as String) ++ ")."
}
