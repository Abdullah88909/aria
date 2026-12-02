%dw 2.0
// Strict current-employer search; this does not request paid email enrichment.
output application/json
var title = trim(vars.toolCall.title default "")
// Translate display labels into equivalent titles, without broadening departments.
var aliases = {
  "Founder / CEO": ["founder", "CEO", "chief executive officer"],
  "VP of Sales": ["VP of Sales", "vice president of sales", "vice president sales"],
  "Head of Marketing": ["head of marketing"],
  "Head of Operations": ["head of operations"],
  "Head of Engineering": ["head of engineering"]
}
---
{
  organization_ids: [vars.apolloOrg.organization_id],
  person_titles: aliases[title] default [title],
  include_similar_titles: false,
  page: 1,
  per_page: 25
}
