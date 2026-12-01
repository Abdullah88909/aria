%dw 2.0
output application/java
import take from dw::core::Arrays
var rows = payload.people default null
fun norm(v) = lower(trim((v default "") as String))
// Never reconstruct a masked surname.
fun displayName(p) = if (p.name is String and not isEmpty(trim(p.name))) p.name else p.first_name default null
var here = if (rows is Array) rows filter ((p) -> p is Object and p.title is String and displayName(p) is String and
  (if (p.organization.id != null) p.organization.id == vars.apolloOrg.organization_id else
   ((not isEmpty(norm(p.organization.name))) and norm(p.organization.name) == norm(vars.apolloOrg.facts.name)))) else []
---
{
  status: if (not (rows is Array)) "unreadable" else if (isEmpty(here)) "no_confirmed_matches" else "found",
  contacts: take(here,3) map ((p) -> {
    name:displayName(p), title:p.title, organization:p.organization.name default vars.apolloOrg.facts.name,
    source_url:if ((p.id default "") matches /^[A-Za-z0-9]+$/) "https://app.apollo.io/#/people/" ++ p.id else null
  })
}
