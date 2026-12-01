%dw 2.0
output application/java
// Salesforce bulk writes can succeed at the transport level while rejecting the row.
var rows = if (payload is Array) payload else payload.items default []
var row = rows[0] default {}
---
{ok: sizeOf(rows) == 1 and (row.successful default row.success default false) == true,
 id: row.id default row.payload.id default null}
