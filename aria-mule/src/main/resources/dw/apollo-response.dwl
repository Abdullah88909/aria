%dw 2.0
// Shape Apollo MCP response into ARIA's company profile.
// Input: payload (raw JSON text string from Apollo MCP, or object for tests)
// Output: {contacts: [{name, title, linkedin_url}] max 3, tech_stack: [String], funding: {round, amount_usd, date, investors} | null, domain}
output application/java
import try from dw::Runtime
import take from dw::core::Arrays

// Parse: accept both a raw JSON string and a pre-parsed object (for tests).
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
var body   = if (parsed.success and (parsed.result is Object)) parsed.result else {}

var org    = if (body.organization is Object) body.organization else {}
var people = if (body.people is Array) body.people else (if (body.contacts is Array) body.contacts else [])

// Up to 3 contacts using take to avoid null on empty list; never log names.
var contacts = (take(people filter ((pt) -> pt is Object), 3)) map ((pt) -> {
  name:         if (pt.name         is String) pt.name         as String else null,
  title:        if (pt.title        is String) pt.title        as String else null,
  linkedin_url: if (pt.linkedin_url is String) pt.linkedin_url as String else null
})

// Tech stack: list of tool/product names from Apollo's current_technologies.
var techItems = if (org.current_technologies is Array) org.current_technologies
                else if (org.technologies is Array) org.technologies
                else []
var techStack = (techItems filter ((t) -> t is Object)) map ((t) ->
  if (t.name is String) t.name as String else ""
) filter ((s) -> not isEmpty(s))

// Funding: latest round from funding_events array.
var fundingEvents = if (org.funding_events is Array) org.funding_events else []
fun eventDate(e) = (e.date default e.funded_date default "") as String
var datedEvents = (fundingEvents filter ((e) -> e is Object and (eventDate(e) matches /^\d{4}-\d\d-\d\d.*/))) orderBy ((e) -> eventDate(e))
var latestFunding = if (sizeOf(datedEvents) == sizeOf(fundingEvents)) datedEvents[-1] default null else null
var funding = if (latestFunding != null) {
  round:      if (latestFunding."type" is String) latestFunding."type" as String else (if (latestFunding."round" is String) latestFunding."round" as String else null),
  amount_usd: if (latestFunding.amount is Number) latestFunding.amount else null,
  date:       eventDate(latestFunding),
  investors:  if (latestFunding.investors is Array) ((latestFunding.investors filter ((i) -> i is Object)) map ((i) -> if (i.name is String) i.name as String else "")) filter ((s) -> not isEmpty(s)) else []
} else null

var domain = if (org.website_url is String) org.website_url as String else (if (vars.toolCall.query is String) vars.toolCall.query as String else null)
---
{
  facts: {name: org.name, industry: org.industry, size: org.estimated_num_employees, country: org.country, "type": if (not isEmpty(org.publicly_traded_symbol default "")) "public company" else if (org.acquired_by is Object or org.acquisition.acquirer is Object) "acquired company" else null},
  (organization_id: org.id) if (org.id is String),
  verified_domain: org.primary_domain default org.website_url default null,
  contacts:   contacts,
  tech_stack: techStack,
  funding:    funding,
  domain:     domain
}
