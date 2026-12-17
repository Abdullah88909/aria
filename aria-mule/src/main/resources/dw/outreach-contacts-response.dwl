%dw 2.0
// Only display named people whose current employer and role match this lookup.
output application/java
import take, some from dw::core::Arrays
var rows = payload.people default null
var role = vars.toolCall.title default ""
// Compare whole words so CEO does not match an unrelated acronym.
fun words(v) = trim(lower((v default "") as String) replace /[^a-z0-9]+/ with " ")
var aliases = {
  "Founder / CEO": ["founder", "ceo", "chief executive officer"],
  "VP of Sales": ["vp of sales", "vice president of sales", "vice president sales"],
  "Head of Marketing": ["head of marketing"],
  "Head of Operations": ["head of operations"],
  "Head of Engineering": ["head of engineering"]
}
var wanted = aliases[role] default [words(role)]
fun matchingTitle(v) = do {
  var title = " " ++ words(v) ++ " "
  ---
  (wanted some ((r) -> title contains (" " ++ words(r) ++ " "))) and
  not (["assistant", "former", "retired", "interim assistant"] some ((r) -> title contains (" " ++ r ++ " ")))
}
// Accept actual provider names, never masked strings or template placeholders.
fun named(v) = v is String and not isEmpty(trim(v)) and not (v matches /.*[\*{}<>].*/)
fun first(p) = if (named(p.first_name)) trim(p.first_name) else if (named(p.name)) (trim(p.name) splitBy " ")[0] else null
var here = if (rows is Array) rows filter ((p) -> p is Object and
  (p.id is String and (p.id matches /^[A-Za-z0-9]+$/)) and first(p) != null and
  p.title is String and matchingTitle(p.title) and p.organization is Object and
  (if (p.organization.id != null) p.organization.id == vars.apolloOrg.organization_id else
    (not isEmpty(words(p.organization.name)) and words(p.organization.name) == words(vars.apolloOrg.facts.name)))) else []
var unique = here distinctBy ((p) -> p.id)
---
{
  status: if (not (rows is Array)) "unreadable" else if (isEmpty(unique)) "no_confirmed_matches" else "found",
  has_more: (if (payload.total_entries is Number) payload.total_entries > 25 else false) or sizeOf(unique) > 25,
  contacts: take(unique, 25) map ((p) -> {
    id: p.id,
    name: if (named(p.name)) trim(p.name) else first(p),
    first_name: first(p),
    title: p.title,
    email: if (p.email is String and (trim(p.email) matches /^[^\s@<>,;']+@[^\s@<>,;']+\.[^\s@<>,;']+$/)) lower(trim(p.email)) else null,
    organization: p.organization.name default vars.apolloOrg.facts.name,
    source_url: "https://app.apollo.io/#/people/" ++ p.id
  })
}
