%dw 2.0
// 0.8.0 Sync: read the Salesforce connector's create/update result (one record) into {ok, id, error}.
// The connector returns {successful, items: [{id, successful, errors: [{message, statusCode}]}]}.
output application/java
// The first item.
var item = (payload.items default [])[0] default {}
---
{
  // Saved?
  ok: (item.successful default payload.successful default false) as Boolean,
  // The record id.
  id: item.id default null,
  // Salesforce's first error message, if any (safe to show: it describes the record, not our keys).
  error: ((item.errors default [])[0].message default null)
}
