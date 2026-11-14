%dw 2.0
// One safe ERROR log line for an unexpected discover error (0.7.1): error type, step, and the first line of Mule's description
// with quoted text and long numbers removed and cut to 160 characters (no bodies, headers or keys).
output text/plain
// The first line of the description.
var first = (((error.description default "") as String) splitBy /\r?\n/)[0] default ""
// Quoted parts and long digit runs replaced, so no data values leak.
var cleaned = ((first replace /"[^"]*"/ with "\"...\"") replace /'[^']*'/ with "'...'") replace /[0-9]{6,}/ with "#"
---
"ARIA discover internal error, error=" ++ ((error.errorType.namespace default "?") as String) ++ ":" ++ ((error.errorType.identifier default "?") as String)
  ++ ", step=" ++ ((vars.step default "unknown") as String)
  ++ ", detail=" ++ (if (sizeOf(cleaned) > 160) cleaned[0 to 159] else cleaned)
  ++ ", correlation_id=" ++ correlationId
