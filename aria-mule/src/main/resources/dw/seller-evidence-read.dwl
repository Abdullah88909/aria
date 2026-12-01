%dw 2.0
output application/java
import try from dw::Runtime
var text = ((payload.content default []) filter ((b) -> b."type" == "text"))[0].text
var reply = try(() -> read(trim(text),"application/json")).result default {}
var pages = vars.evidencePages default []
var domain = lower(vars.candidate.domain)
var findings = if (reply.findings is Array) reply.findings else []
fun host(url) = ((lower(url) replace /^https?:\/\/(www\.)?/ with "") splitBy "/")[0]
fun named(quote) = ((lower(quote) scan /[a-z0-9-]+(?:\.[a-z0-9-]+)+/) map ((m) -> m[0] replace /^www\./ with "")) contains domain
---
// Own-site evidence, or a third-party passage explicitly identifying this domain.
(findings filter ((f) -> f is Object and ((vars.icp.intent.other default []) contains f.requirement) and
  (["confirmed","contradicted"] contains f.verdict) and f.source is Number and f.source >= 0 and floor(f.source)==f.source and f.source < sizeOf(pages) and
  f.quote is String and sizeOf(trim(f.quote)) >= 12 and (pages[f.source].text contains f.quote) and
  (host(pages[f.source].url)==domain or named(f.quote)))) map ((f) -> {requirement:f.requirement,verdict:f.verdict,quote:f.quote,source_url:pages[f.source].url})
