%dw 2.0
// Read one Salesforce create/update result, whether Mule returns a row array or a wrapper object.
output application/java
// Create returns a row array in this connector; update can return an object with an items array.
var rows = if (payload is Array) payload else if (payload.items is Array) payload.items else []
// The first result row.
var item = rows[0] default {}
// Salesforce errors can be a list or one object, depending on the connector operation.
var errors = if (item.errors is Array) item.errors else if (item.errors is Object) [item.errors] else []
var firstError = errors[0] default {}
---
{
  ok: sizeOf(rows) == 1 and ((item.successful default item.success default payload.successful default false) as Boolean),
  id: item.id default item.payload.id default null,
  error: if (firstError is String) firstError else firstError.message default item.message default payload.message default null
}
