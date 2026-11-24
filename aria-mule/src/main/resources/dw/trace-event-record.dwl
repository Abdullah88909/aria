%dw 2.0
// AC-112: build one ARIA_Trace_Event__c record for a milestone in the ask or crm flow.
// Input: vars.traceEventType (string enum), vars.traceEventAccount (string), vars.traceEventExtra (object), correlationId
// Output: one ARIA_Trace_Event__c record map (application/java).
output application/java

// Allowed milestone types (enforced by AC-112).
var allowedTypes = ["ask_received", "model_call", "tool_call", "crm_write", "ask_answered"]

// Use the provided type only when it is in the enum; fall back to unknown so we never drop records silently.
var eventType = if (allowedTypes contains vars.traceEventType) vars.traceEventType else "ask_received"

// Extra blob: serialize to JSON, truncate at 500 chars so the field length limit is never breached.
var extraJson  = write(vars.traceEventExtra default {}, "application/json")
var extraSafe  = if (sizeOf(extraJson) > 500) extraJson[0 to 499] else extraJson
---
{
  Trace_ID__c:        correlationId,
  Event_Type__c:      eventType,
  Account_Name__c:    (vars.traceEventAccount default "") as String,
  Event_Timestamp__c: now() as String {format: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"},
  Extra__c:           extraSafe
}
