%dw 2.0
output application/java
import try from dw::Runtime
var c = vars.candidate
var rules = vars.icp.intent default {}
var lookup = vars.stageRecord default {}
fun key(v) = lower(trim((v default "") as String))
fun host(v) = (((key(v) replace /^https?:\/\// with "") replace /^www\./ with "") replace /\/.*$/ with "")
fun roundKey(v) = (key(v) replace /[ _-]+/ with "")
var f = lookup.funding default {}
var date = try(() -> ((f.date default "")[0 to 9] as Date)).result default null
var trustworthy = host(lookup.verified_domain) == c.domain and date != null and date <= (now() as Date) and not isEmpty(key(f.round))
var stages = rules.stages default []
var stage = if (trustworthy) ((stages filter ((s) -> roundKey(s) == roundKey(f.round)))[0] default f.round) else null
var sizeNumbers = (((c.size default "") as String) replace /,/ with "") scan /[0-9]+/
var lo = if (isEmpty(sizeNumbers)) null else sizeNumbers[0][0] as Number
var hi = if (sizeOf(sizeNumbers)>1) sizeNumbers[1][0] as Number else if (((c.size default "") as String) contains "+") null else lo
var minSize = max([rules.minEmployees default 0, vars.discoverRequest.filters.min_employees default 0])
var maxSize = rules.maxEmployees
fun check(value, choices, label) = if (isEmpty(choices)) null else if (isEmpty(key(value))) {status:"research",reason:label ++ " unverified"} else if ((choices map ((x) -> key(x))) contains key(value)) null else {status:"outside",reason:label ++ " outside target"}
// An empty ruleset only qualifies companies if the seller explicitly chose an unrestricted audience.
var constrained = (not isEmpty(stages ++ (rules.countries default []) ++ (rules.industries default []) ++ (rules.other default []))) or rules.minEmployees != null or rules.maxEmployees != null
var proof = vars.requirementEvidence default []
var missing = (rules.other default []) filter ((req) -> not ((proof filter ($.verdict=="confirmed") map $.requirement) contains req))
var contrary = (proof filter ($.verdict=="contradicted"))[0]
var checks = [
  if ((not constrained) and isEmpty(vars.icp.coverage.unrestricted default "")) {status:"research",reason:"Buyer requirements have not been verified"} else null,
  if (isEmpty(stages)) null else if (key(c."type") == "public company") {status:"outside",reason:"Public company"} else if (key(c."type") == "acquired company") {status:"outside",reason:"Company was acquired"} else if (lookup.unavailable default false) {status:"research",reason:"Funding provider unavailable; retry verification"} else if (stage == null) {status:"research",reason:"Latest funding stage unverified"} else if ((stages map roundKey($)) contains roundKey(stage)) null else {status:"outside",reason:"Latest round outside target"},
  check(c.country, rules.countries default [], "HQ country"),
  if (not isEmpty(vars.discoverRequest.filters.regions default [])) check(c.country, vars.clayQuery.used.countries default [], "Selected region") else null,
  check(c.industry, rules.industries default [], "Industry"),
  if ((hi != null and hi < minSize) or (maxSize != null and lo != null and lo > maxSize)) {status:"outside",reason:"Employee count outside target"} else if ((minSize > 0 and (lo == null or lo < minSize)) or (maxSize != null and (hi == null or hi > maxSize))) {status:"research",reason:"Exact employee count unverified"} else null,
  if (contrary != null) {status:"outside",reason:"Evidence contradicts " ++ contrary.requirement} else if (isEmpty(missing)) null else {status:"research",reason:"Needs evidence: " ++ (missing joinBy ", ")}
] filter ((x) -> x != null)
var decision = ((checks filter ((x) -> x.status == "outside"))[0]) default (checks[0]) default {status:"match",reason:"Passed configured requirements"}
---
(decision - "reason") ++ {
  // Retain the precise missing requirement when optional company enrichment failed.
  reason: if (isEmpty(stages) and (lookup.unavailable default false) and decision.status == "research" and (decision.reason endsWith "unverified")) decision.reason ++ ". Apollo could not retrieve company details." else decision.reason,
  (evidence:proof) if (not isEmpty(proof)), stage:stage, date:if (trustworthy) f.date else null, source:if (trustworthy) "Apollo" else null}
