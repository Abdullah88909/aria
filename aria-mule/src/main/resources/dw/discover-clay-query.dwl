%dw 2.0
// Map the ICP (vars.icp) plus request filters (vars.discoverRequest.filters) to ONE Clay company search query.
// Uses only Clay query fields documented by Clay: industry, estimated_employee_count, locations.any(is_headquarters, country_name).
// Output: {query, used: {industries, countries, min_employees}, unmapped_industry_keywords}.
output application/java
// The ICP criteria.
var crit = (vars.icp.criteria default []) filter ((c) -> c is Object)
// The request filters (may be null).
var f = vars.discoverRequest.filters default {}
// One criterion by id, or null.
fun criterion(id) = (crit filter ((c) -> c.id == id))[0] default null
// The group with the most points in a criterion (the best-fit group), or null.
fun topGroup(c) = ((c.groups default []) orderBy ((g) -> -((g.points default 0) as Number)))[0] default null
// ICP industry keywords -> Clay (LinkedIn) industry names. Keywords not listed here are reported, never guessed.
var industryMap = {
  "financial services": ["Financial Services"], "financial": ["Financial Services"], "banking": ["Banking"], "bank": ["Banking"],
  "capital markets": ["Capital Markets"], "insurance": ["Insurance"], "health care": ["Hospitals and Health Care"],
  "healthcare": ["Hospitals and Health Care"], "hospital": ["Hospitals and Health Care"], "medical": ["Medical Equipment Manufacturing"],
  "pharmaceutical": ["Pharmaceutical Manufacturing"], "retail": ["Retail"], "manufacturing": ["Manufacturing"],
  "telecommunications": ["Telecommunications"], "telecom": ["Telecommunications"], "wireless": ["Wireless Services"],
  "government": ["Government Administration"], "public sector": ["Government Administration"], "public administration": ["Government Administration"],
  "armed forces": ["Armed Forces"], "utilities": ["Utilities"], "software": ["Software Development"],
  "technology": ["Technology, Information and Internet"], "internet": ["Technology, Information and Internet"],
  "information technology": ["IT Services and IT Consulting"], "it services": ["IT Services and IT Consulting"],
  // 0.9.3: education (colleges, schools, e-learning), plus other common B2B markets.
  "education": ["Higher Education", "Primary and Secondary Education", "Education Administration Programs", "E-Learning Providers"],
  "higher education": ["Higher Education"], "university": ["Higher Education"], "universities": ["Higher Education"],
  "college": ["Higher Education"], "colleges": ["Higher Education"], "school": ["Primary and Secondary Education"],
  "schools": ["Primary and Secondary Education"], "k-12": ["Primary and Secondary Education"], "e-learning": ["E-Learning Providers"],
  "edtech": ["E-Learning Providers"], "nonprofit": ["Non-profit Organizations"], "non-profit": ["Non-profit Organizations"],
  "real estate": ["Real Estate"], "construction": ["Construction"], "accounting": ["Accounting"], "legal": ["Legal Services", "Law Practice"],
  "law": ["Law Practice", "Legal Services"], "consulting": ["Business Consulting and Services"], "marketing": ["Advertising Services"],
  "advertising": ["Advertising Services"], "hospitality": ["Hospitality"], "logistics": ["Transportation, Logistics, Supply Chain and Storage"],
  "staffing": ["Staffing and Recruiting"], "recruiting": ["Staffing and Recruiting"], "biotech": ["Biotechnology Research"],
  "biotechnology": ["Biotechnology Research"], "automotive": ["Motor Vehicle Manufacturing"], "media": ["Broadcast Media Production and Distribution"],
  "dental": ["Medical Practices", "Hospitals and Health Care"], "dental clinic": ["Medical Practices", "Hospitals and Health Care"],
  "dental clinics": ["Medical Practices", "Hospitals and Health Care"], "dentistry": ["Medical Practices"],
  "clinic": ["Medical Practices", "Hospitals and Health Care"], "clinics": ["Medical Practices", "Hospitals and Health Care"],
  "medical practice": ["Medical Practices"], "medical practices": ["Medical Practices"],
  "pharmacy": ["Pharmaceutical Manufacturing"], "wellness": ["Wellness and Fitness Services"],
  "fitness": ["Wellness and Fitness Services"], "gym": ["Wellness and Fitness Services"],
  "startup": ["Software Development", "Technology, Information and Internet"],
  "startups": ["Software Development", "Technology, Information and Internet"],
  "saas": ["Software Development"], "b2b saas": ["Software Development"],
  "b2b": ["Software Development", "IT Services and IT Consulting"]
}
// Short country codes and other spellings -> the country name Clay uses.
var countryMap = {"us": "United States", "usa": "United States", "u.s.": "United States", "united states of america": "United States", "ca": "Canada",
  "uk": "United Kingdom", "gb": "United Kingdom", "great britain": "United Kingdom", "england": "United Kingdom", "scotland": "United Kingdom",
  "wales": "United Kingdom", "northern ireland": "United Kingdom", "the netherlands": "Netherlands", "czech republic": "Czechia"}
// Keep only safe characters in a value that goes inside quotes (no quotes or backslashes can get in).
fun safe(s) = trim(((s default "") as String) replace /[^A-Za-z0-9 &,.'()\-]/ with "")
// Capitalise each word ("united states" -> "United States").
fun titleCase(s) = ((s as String) splitBy " ") map ((w) -> if (isEmpty(w)) w else upper(w[0]) ++ (if (sizeOf(w) > 1) w[1 to -1] else "")) joinBy " "
// The industry keywords of the best-fit industry group.
var industryKeywords = ((topGroup(criterion("industry")).keywords) default []) map ((k) -> lower(trim(k as String)))
// Clay industry names for those keywords (max 10).
var industries = ((flatten(industryKeywords map ((k) -> industryMap[k] default []))) distinctBy ((x) -> x)) filter ((x, i) -> i < 10)
// Keywords with no known Clay industry name.
var unmapped = industryKeywords filter ((k) -> industryMap[k] == null)
// 0.7.6: region keys the web app sends (for example "north_america") -> the country names inside that region.
var regionKeys = {
  // US and Canada.
  "north_america": ["united states", "canada"],
  // UK and Ireland.
  "uk_ireland": ["united kingdom", "ireland"],
  // European Union members.
  "eu": ["austria", "belgium", "bulgaria", "croatia", "cyprus", "czechia", "denmark", "estonia", "finland", "france", "germany", "greece", "hungary", "italy", "latvia", "lithuania", "luxembourg", "malta", "netherlands", "poland", "portugal", "romania", "slovakia", "slovenia", "spain", "sweden"],
  // Asia-Pacific.
  "apac": ["australia", "new zealand", "japan", "singapore", "india", "south korea", "hong kong", "china", "taiwan", "indonesia", "malaysia", "philippines", "thailand", "vietnam"],
  // Latin America.
  "latam": ["brazil", "mexico", "argentina", "chile", "colombia", "peru"],
  // Middle East and Africa.
  "mea": ["united arab emirates", "saudi arabia", "israel", "south africa", "egypt", "nigeria", "kenya", "qatar", "turkey"]
}
// Country values: the request's regions (region keys expanded to countries), else the best-fit region group of the ICP.
var rawCountries = if (f.regions is Array) flatten(f.regions map ((r) -> regionKeys[lower(trim(r as String))] default [r])) else ((topGroup(criterion("region")).values) default [])
// Clay country names (mapped, title-cased, safe, max 30).
var countries = ((rawCountries map ((v) -> do { var k = lower(trim(v as String)) --- safe(countryMap[k] default titleCase(k)) })) filter ((x) -> not isEmpty(x)) distinctBy ((x) -> x)) filter ((x, i) -> i < 30)
// 0.7.6: the smallest employee band that still earns points, so part-fit companies are found too and scores can differ.
// (Before, the query used the full-points band, so every company found got full size points: a flat score.)
var icpMinEmployees = (((((criterion("employees").bands default []) filter ((b) -> (b is Object) and (b.min is Number) and ((b.points default 0) as Number) > 0)) orderBy ((b) -> b.min as Number))[0].min) default 0)
// 0.9.1: the LARGEST size that still earns points. If the biggest band earns 0 (for example "200+ employees: 0 points"), companies that big
// can never fit, so the search stops just below it. Without this, a small-company profile got GitHub, Amazon and Google, all with the same score.
var empBands = ((criterion("employees").bands default []) filter ((b) -> (b is Object) and (b.min is Number))) orderBy ((b) -> b.min as Number)
// The highest band that earns points.
var topScoringMin = ((empBands filter ((b) -> ((b.points default 0) as Number) > 0))[-1].min) default null
// The first zero-point band above it (its min is the cut-off), or null when the top band earns points.
var cutBand = if (topScoringMin == null) null else ((empBands filter ((b) -> (((b.points default 0) as Number) == 0) and ((b.min as Number) > (topScoringMin as Number))))[0] default null)
// Largest employee count to search for, or null for no upper limit.
var maxEmployees = if (cutBand == null) null else ((cutBand.min as Number) - 1)
// Smallest employee count: the request's min_employees, else the ICP's.
var minEmployees = (f.min_employees default icpMinEmployees) as Number
// The query parts.
var clauses = (if (isEmpty(industries)) [] else ["(" ++ ((industries map ((x) -> "industry = \"" ++ safe(x) ++ "\"")) joinBy " or ") ++ ")"])
  ++ (if (isEmpty(countries)) [] else ["locations.any(is_headquarters = true and (" ++ ((countries map ((x) -> "country_name = \"" ++ x ++ "\"")) joinBy " or ") ++ "))"])
  ++ (if (minEmployees > 0) ["estimated_employee_count >= " ++ (floor(minEmployees) as String)] else [])
  // 0.9.1: the upper size limit, when the profile has one.
  ++ (if ((maxEmployees != null) and (maxEmployees >= minEmployees)) ["estimated_employee_count <= " ++ (floor(maxEmployees as Number) as String)] else [])
---
{
  // The Clay query (a match-all size rule when the ICP gives nothing to filter on).
  query: "select from companies where " ++ (if (isEmpty(clauses)) "estimated_employee_count >= 1" else (clauses joinBy " and ")),
  // What was used, for the reply.
  used: {industries: industries, countries: countries, min_employees: if (minEmployees > 0) minEmployees else null, max_employees: maxEmployees},
  // ICP keywords that could not be mapped to a Clay industry.
  unmapped_industry_keywords: unmapped
}
