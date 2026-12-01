%dw 2.0
// Read the provider's reply (Clay "run the search" reply, or the mock file) into {ok, rows, resultsReturned, quota, shape} (0.7.1: tolerant).
// Documented Clay shape (developers.clay.com, runQueryMode, NextQueryModeCompanyResultsResponse):
//   {data: [company...], has_more, exhaustion_reason?, source_type: "companies", period_quota?: {limit, used, remaining, resets_at}}
//   company: {clay_company_id, name, size, type, domain, country, industry, location, description, linkedin_url, annual_revenue, total_funding_amount_range_usd (number)}.
// Also accepted, in case the reply differs: rows under results/companies/records/items (or data.results/data.items), a bare list,
// and other field names (website/url/company_domain, company_name, employee_count, industries[], location as an object, ...).
// Every row comes out with the documented field names, values as text (funding as a number), or null.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// Read the body: JSON is used directly; text or bytes are parsed as JSON; failures become null.
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
// The parsed value, or null.
var raw = if (parsed.success) parsed.result else null
// The body as an object ({} for a bare list or anything else).
var body = if (raw is Object) raw else {}
// Where the rows are, by name (for the log), in order of preference.
var rowsKey =
  if (raw is Array) "(list)"
  else if (body.data is Array) "data"
  else if ((body.data is Object) and (body.data.results is Array)) "data.results"
  else if ((body.data is Object) and (body.data.items is Array)) "data.items"
  else if (body.results is Array) "results"
  else if (body.companies is Array) "companies"
  else if (body.records is Array) "records"
  else if (body.items is Array) "items"
  else "none"
// The raw rows (real objects only).
var rawRows = (
  if (rowsKey == "(list)") raw
  else if (rowsKey == "data") body.data
  else if (rowsKey == "data.results") body.data.results
  else if (rowsKey == "data.items") body.data.items
  else if (rowsKey == "results") body.results
  else if (rowsKey == "companies") body.companies
  else if (rowsKey == "records") body.records
  else if (rowsKey == "items") body.items
  else []) filter ((r) -> r is Object)
// Text from a value: text stays, numbers become text, a list gives its first text, an object gives its "name"; else null.
fun txt(v) = if (v is String) (if (isEmpty(trim(v as String))) null else trim(v as String))
  else if (v is Number) (v as String)
  else if (v is Array) (((v filter ((x) -> x is String))[0]) default null)
  else if (v is Object) (if (v.name is String) v.name as String else null)
  else null
// The first non-null text among several values.
fun pick(vals) = (((vals map ((v) -> txt(v))) filter ((x) -> x != null))[0]) default null
// A location object as one text ("San Francisco, California, United States").
fun placeText(l) = if (l is Object) (if (l.name is String) l.name as String else do { var parts = ([l.city, l.state_or_province default l.state, l.country default l.country_name] filter ((x) -> x is String)) --- if (isEmpty(parts)) null else parts joinBy ", " }) else txt(l)
// Funding as a number: a number stays, text like "$705,300,000" becomes a number, anything else null.
fun money(v) = if (v is Number) v else do { var d = if (v is String) ((v as String) replace /[\$,\s]/ with "") else "" --- if (d matches /[0-9]{1,15}(\.[0-9]{1,2})?/) (d as Number) else null }
// The quota object, under period_quota (documented) or quota / periodQuota.
var q = if (body.period_quota is Object) body.period_quota else if (body.quota is Object) body.quota else if (body.periodQuota is Object) body.periodQuota else null
// Field names of the first row (names only, for the log; max 20).
var firstFields = if (isEmpty(rawRows)) "none" else ((keysOf(rawRows[0]) map ((k) -> k as String)) filter ((k, i) -> i < 20)) joinBy "|"
---
// Clay treated the query as a people search: not usable here.
if ((body.source_type is String) and (body.source_type == "people")) {ok: false, status: 502, error: "PROVIDER_ERROR", message: "Clay ran the query as a people search, not a company search.", rows: [], resultsReturned: 0, quota: null, shape: {rows_key: rowsKey, top_keys: "people", first_row_fields: "none", source_type: "people", has_more: null, exhaustion_reason: null}}
else if (rowsKey == "none") {ok: false, status: 502, error: "BAD_PROVIDER_REPLY", message: "Company search returned an unreadable result list.", rows: [], resultsReturned: 0, quota: null}
else {
  // Read fine (an empty list is fine too).
  ok: true,
  // Rows with the documented field names.
  rows: rawRows map ((r) -> {
    // Clay's id.
    clay_company_id: r.clay_company_id default r.id default null,
    // Company name.
    name: pick([r.name, r.company_name, r.companyName]),
    // Web domain (tidied later).
    domain: pick([r.domain, r.website, r.website_url, r.url, r.company_domain, r.companyDomain]),
    // Employee band or count, as text.
    size: pick([r.size, r.employee_count_range, r.employee_range, r.employee_count, r.estimated_employee_count, r.employees]),
    // Company type.
    "type": pick([r."type", r.company_type]),
    // Industry (first one if a list).
    industry: pick([r.industry, r.industries]),
    // Headquarters location text.
    location: placeText(r.location default r.headquarters default r.hq),
    // Country.
    country: pick([r.country, r.country_name, r.hq_country, (if (r.location is Object) (r.location.country default r.location.country_name) else null)]),
    // Revenue band.
    annual_revenue: pick([r.annual_revenue, r.revenue, r.revenue_range]),
    // Funding (number).
    total_funding_amount_range_usd: money(r.total_funding_amount_range_usd default r.total_funding_usd default r.total_funding),
    // Description.
    description: pick([r.description, r.short_description]),
    // LinkedIn page.
    linkedin_url: pick([r.linkedin_url, r.linkedin, r.linkedinUrl])
  }),
  // How many results Clay counted against the quota (rows it sent).
  resultsReturned: sizeOf(rawRows),
  // The quota, or null.
  quota: if (q == null) null else {limit: q.limit default null, used: q.used default null, remaining: q.remaining default null, resets_at: q.resets_at default null},
  // Safe shape facts for the log (names and flags only).
  shape: {
    // Where the rows were found.
    rows_key: rowsKey,
    // The reply's top-level field names.
    top_keys: if (raw is Object) ((keysOf(body) map ((k) -> k as String)) joinBy "|") else if (raw is Array) "(list)" else "unreadable",
    // The first row's field names.
    first_row_fields: firstFields,
    // Clay's source type.
    source_type: if (body.source_type is String) body.source_type else null,
    // More pages?
    has_more: if (body.has_more is Boolean) body.has_more else null,
    // Why Clay stopped.
    exhaustion_reason: if (body.exhaustion_reason is String) body.exhaustion_reason else null
  }
}
