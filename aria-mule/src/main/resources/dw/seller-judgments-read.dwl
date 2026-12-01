%dw 2.0
import first from dw::core::Strings
output application/java
import try from dw::Runtime
var raw = ((payload.content default []) filter ((b) -> b."type" == "text"))[0].text
var obj = try(() -> read(trim(raw),"application/json")).result default {}
var items = if (obj.judgments is Array) obj.judgments else []
var criteria = vars.icp.criteria default []
---
(items filter ((j) -> j is Object) map ((j) -> do {
  var c = (criteria filter ((v) -> v.id == j.criterion and v."type" == "keyword_groups"))[0]
  var fact = if (c == null) null else vars.candidate[c.field]
  var valid = c != null and fact is String and j.quote is String and sizeOf(trim(j.quote)) >= 3 and (fact contains j.quote) and j.reason is String and (not isEmpty(trim(j.reason))) and j.group is Number and floor(j.group) == j.group and j.group >= 0 and j.group < sizeOf(c.groups)
  ---
  if (valid) {criterion:c.id,points:c.groups[j.group].points,quote:j.quote,reason:first(trim(j.reason), 240),source:vars.discoverConfig.provider} else null
}) filter ($ != null)) distinctBy $.criterion
