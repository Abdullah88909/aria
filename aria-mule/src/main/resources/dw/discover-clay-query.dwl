%dw 2.0
// Map the ICP (vars.icp) plus request filters (vars.discoverRequest.filters) to ONE Clay company search query.
// Industries come from vars.aiIndustries (Claude's understanding of the ICP) — no hardcoded keyword map.
// Employee bands and country mapping remain deterministic.
// Output: {query, used: {industries, countries, min_employees, max_employees}}
output application/java
// The ICP criteria.
var crit = (vars.icp.criteria default []) filter ((c) -> c is Object)
// The request filters (may be null).
var f = vars.discoverRequest.filters default {}
// One criterion by id, or null.
fun criterion(id) = (crit filter ((c) -> c.id == id))[0] default null
// The group with the most points in a criterion (the best-fit group), or null.
fun topGroup(c) = ((c.groups default []) orderBy ((g) -> -((g.points default 0) as Number)))[0] default null
// Industries from Claude's ICP understanding (set by discover.xml before this runs); empty = no industry filter.
var industries = if (vars.icp.intent == null and vars.aiIndustries == null) ((topGroup(criterion("industry")).keywords default []) filter ((x,i) -> i < 10)) else if (vars.aiIndustries is Array)
  ((vars.aiIndustries filter ((i) -> (i is String) and not isEmpty(trim(i as String)))) distinctBy ((x) -> x)) filter ((x, i) -> i < 10)
  else []
// Short country codes and other spellings -> the country name Clay uses.
var countryMap = {"us": "United States", "usa": "United States", "u.s.": "United States", "united states of america": "United States", "ca": "Canada",
  "uk": "United Kingdom", "gb": "United Kingdom", "great britain": "United Kingdom", "england": "United Kingdom", "scotland": "United Kingdom",
  "wales": "United Kingdom", "northern ireland": "United Kingdom", "the netherlands": "Netherlands", "czech republic": "Czechia"}
// Keep only safe characters in a value that goes inside quotes (no quotes or backslashes can get in).
fun safe(s) = trim(((s default "") as String) replace /[^A-Za-z0-9 &,.'()\-]/ with "")
// Capitalise each word ("united states" -> "United States").
fun titleCase(s) = ((s as String) splitBy " ") map ((w) -> if (isEmpty(w)) w else upper(w[0]) ++ (if (sizeOf(w) > 1) w[1 to -1] else "")) joinBy " "
// 0.7.6: region keys the web app sends (for example "north_america") -> the country names inside that region.
var regionKeys = {
  "north_america": ["united states", "canada"],
  "uk_ireland": ["united kingdom", "ireland"],
  "eu": ["austria", "belgium", "bulgaria", "croatia", "cyprus", "czechia", "denmark", "estonia", "finland", "france", "germany", "greece", "hungary", "italy", "latvia", "lithuania", "luxembourg", "malta", "netherlands", "poland", "portugal", "romania", "slovakia", "slovenia", "spain", "sweden"],
  "apac": ["australia", "new zealand", "japan", "singapore", "india", "south korea", "hong kong", "china", "taiwan", "indonesia", "malaysia", "philippines", "thailand", "vietnam"],
  "latam": ["brazil", "mexico", "argentina", "chile", "colombia", "peru"],
  "mea": ["united arab emirates", "saudi arabia", "israel", "south africa", "egypt", "nigeria", "kenya", "qatar", "turkey"]
}
// Country values: the request's regions (region keys expanded to countries), else the best-fit region group of the ICP.
var rawCountries = if (f.regions is Array) flatten(f.regions map ((r) -> regionKeys[lower(trim(r as String))] default [r])) else if (vars.icp.intent is Object) (vars.icp.intent.countries default []) else ((topGroup(criterion("region")).values) default [])
// Clay country names (mapped, title-cased, safe, max 30).
var countries = ((rawCountries map ((v) -> do { var k = lower(trim(v as String)) --- safe(countryMap[k] default titleCase(k)) })) filter ((x) -> not isEmpty(x)) distinctBy ((x) -> x)) filter ((x, i) -> i < 30)
// Smallest employee band that still earns points.
var icpMinEmployees = (((((criterion("employees").bands default []) filter ((b) -> (b is Object) and (b.min is Number) and ((b.points default 0) as Number) > 0)) orderBy ((b) -> b.min as Number))[0].min) default 0)
// All employee bands ordered ascending.
var empBands = ((criterion("employees").bands default []) filter ((b) -> (b is Object) and (b.min is Number))) orderBy ((b) -> b.min as Number)
// The highest band that earns points.
var topScoringMin = ((empBands filter ((b) -> ((b.points default 0) as Number) > 0))[-1].min) default null
// The first zero-point band above it (its min is the cut-off), or null when the top band earns points.
var cutBand = if (topScoringMin == null) null else ((empBands filter ((b) -> (((b.points default 0) as Number) == 0) and ((b.min as Number) > (topScoringMin as Number))))[0] default null)
// Largest employee count to search for, or null for no upper limit.
var maxEmployees = if (vars.icp.intent is Object) vars.icp.intent.maxEmployees else if (cutBand == null) null else ((cutBand.min as Number) - 1)
// Smallest employee count: the request's min_employees, else the ICP's.
var minEmployees = if (vars.icp.intent is Object) max([f.min_employees default 0, vars.icp.intent.minEmployees default 0]) else f.min_employees default icpMinEmployees
// The query clauses.
var clauses = (if (isEmpty(industries)) [] else ["(" ++ ((industries map ((x) -> "industry = \"" ++ safe(x) ++ "\"")) joinBy " or ") ++ ")"])
  ++ (if (isEmpty(countries)) [] else ["locations.any(is_headquarters = true and (" ++ ((countries map ((x) -> "country_name = \"" ++ x ++ "\"")) joinBy " or ") ++ "))"])
  ++ (if (minEmployees > 0) ["estimated_employee_count >= " ++ (floor(minEmployees) as String)] else [])
  ++ (if ((maxEmployees != null) and (maxEmployees >= minEmployees)) ["estimated_employee_count <= " ++ (floor(maxEmployees as Number) as String)] else [])
---
{
  query: "select from companies where " ++ (if (isEmpty(clauses)) "estimated_employee_count >= 1" else (clauses joinBy " and ")),
  used: {industries: industries, countries: countries, min_employees: if (minEmployees > 0) minEmployees else null, max_employees: maxEmployees}
}
