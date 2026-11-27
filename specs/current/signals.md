# Current behaviour: signals

> Mined by spec-miner from commit da43dd3 on 2026-11-20. Describes the code as it is, not as it should be.
> Sources: aria-mule/src/main/mule/signals.xml, aria-mule/src/main/mule/signals-ai.xml;
> dw/signals-specs.dwl, dw/signals-detect.dwl, dw/signals-ai-candidates.dwl, dw/signals-ai-request.dwl,
> dw/signals-ai-verify.dwl, dw/signals-ai-merge.dwl, dw/account-with-signals.dwl, dw/signals-tool-result.dwl,
> dw/signals-add-result.dwl, dw/signals-batch-response.dwl, dw/icp-batch-validate.dwl, dw/read-model-reply.dwl,
> dw/web-search-request.dwl, dw/web-search-response.dwl (boundary shape only), config/cloud.yaml (ai.signals block),
> tests/aria-dwtest.py (grep), README.md (grep "signal").

Entry points: `aria-tool-buying-signals` (AI tool `buying_signals`, called only from ask.xml) and
`aria-signals-http` (POST /api/v1/signals, routed from main.xml behind Client ID Enforcement).
Discover (discover.xml:476) calls `aria-signals-for-account` directly, which skips the Clay lookup and the AI reader.

### Requirement: Plan four Exa searches per account
<!-- id: signals-specs.dwl -->
<!-- enforced: signals.xml:aria-signals-for-account / dw/signals-specs.dwl, dw/web-search-request.dwl -->
<!-- test: B: 4 search specs; news/hiring 90 days, funding 365 days, tech undated | B: specs use the domain when Clay did not match | 3: tech search query aims at own pages, job posts, customer stories -->

The system SHALL build four search specs: `news` (query `<name> <domain> news`, topic news, start_date today-90d),
`funding` (`<name> funding round raises valuation investment`, topic news, today-365d), `hiring`
(`<name> hiring jobs careers open roles`, today-90d, no topic) and `tech` (`<name> <domain> customer story jobs Salesforce SAP Oracle Workday ServiceNow NetSuite`, no date).
`<name>` MUST be the Clay profile name only when `profile.found` is true, `match_warning` is null and name is a string;
otherwise the domain. It is cut to 80 characters. Each search is Exa neural search, `numResults: 5`, highlights requested
(2 sentences per URL), and `startPublishedDate` set when a start_date is present.

#### Scenario: Clay name mismatch
- **WHEN** the Clay profile has a `match_warning` and lookupDomain is `salesforce.com`
- **THEN** `company` is `salesforce.com` and every query uses the domain, not the Clay name

### Requirement: Searches run in parallel and never fail the account
<!-- id: signals.xml.aria-signals-for-account -->
<!-- enforced: signals.xml:aria-signal-search, aria-signals-for-account (scatter-gather) -->
<!-- test: none -->

The four searches MUST run in a scatter-gather with a 20 000 ms group timeout; each reuses `aria-tool-web-search`
(15 s limit). A single failed search SHALL become `{ok: false, reason: vars.searchError default "search_failed"}`
(reasons seen in tools.xml: `timeout`, `unreachable`, `provider_error`). If the whole group fails or times out, all
four SHALL become `{ok: false, reason: "timeout"}` and a WARN log with only the error identifier and correlation id.
A missing route result becomes `{ok: false, reason: "no_result"}`. `vars.searchSpec` is reset to null afterwards and
`vars.exaCalls` is incremented by 4 regardless of how many searches actually succeeded.

#### Scenario: Group timeout
- **WHEN** the scatter-gather exceeds 20 s
- **THEN** news, funding, hiring and tech are all `{ok:false, reason:"timeout"}` and the rules run anyway (search-based signals become not_available)

### Requirement: Funding signal rule
<!-- id: signals-detect.dwl.funding -->
<!-- enforced: dw/signals-detect.dwl (fundingRule, weRaise, stockTitle, isPublic) -->
<!-- test: B: Stripe funding: recent tender offer -> detected 3 with date + url | 2: "Salesforce-backed Anthropic raises $13 billion" rejected (someone else raising) | 2: public company (Clay type) -> not_detected with a note | B: only old funding news -> Clay total funding, strength 1, says may be out of date | B: funding search failed and no Clay figure -> not_available | 2: mismatched Clay record -> its funding figure is not used -->

Evaluated in order: (1) if the Clay record is trusted (found, no match_warning) and its `type` contains "public",
funding SHALL be `not_detected`, strength 0, with a "Public company ... not applicable" evidence. (2) Else a funding-search
result counts when it is dated, at most 365 days old, its title does not match the stock/IPO/earnings/market regex,
and a subject word (domain root, or first word of the trusted Clay name; 3+ chars) appears 1-4 title words before a
raise word (`raise(s/d/ing)`, `funding`, `series`, `valuation`, `valued`, `tender`) with no block word
(`backed`, `led`, `ceo`, `says`, `and`, `in`, ...) strictly between. Newest hit wins: strength 3 if age <= 90 days, else 2;
evidence = title (200 chars), `source_url` = its URL, `as_of` = its date. (3) Else, if the trusted Clay
`total_funding_usd` is a number: detected, strength 1, evidence "Clay lists total funding of $X ... may be out of date",
`source_url` = Clay `linkedin_url`. (4) Else, if the funding search failed: not_available. (5) Else not_detected.
No entity check is done beyond the subject-word position in the title; the snippet is not used.

#### Scenario: Someone else raising
- **WHEN** the only funding title is "Salesforce-backed Anthropic raises $13 billion" for salesforce.com
- **THEN** funding is `not_detected` (block word "backed" between subject and raise word)

### Requirement: Hiring signal rule
<!-- id: signals-detect.dwl.hiring_surge -->
<!-- enforced: dw/signals-detect.dwl (hiringRule) -->
<!-- test: B: Stripe hiring: 2 Stripe careers pages (Adyen ignored) -> detected, strength 1 (0.9.1: pages alone are not a surge) -->

A hiring-search result counts when it is "about us" (lower-cased title+snippet+URL contains the domain root or the
trusted Clay name, each 3+ chars) and contains a hiring word (`hiring|careers|jobs|job openings|open roles|open positions|recruiting|join our team`); hits are deduplicated by URL. No date check is applied.
Search failed: not_available. No hits: not_detected. Hits: detected, strength 2 if any hit has surge wording
(`hiring spree`, `hiring surge`, `expanding its/the/our team`, `double/doubling its/the team/headcount`), else 1.

#### Scenario: Plain careers pages
- **WHEN** two Stripe careers pages are found with no surge wording
- **THEN** hiring_surge is detected, strength 1, evidence contains "not a surge"

### Requirement: Tech-gaps signal rule
<!-- id: signals-detect.dwl.tech_gaps -->
<!-- enforced: dw/signals-detect.dwl (pageKind, vendors, own) -->
<!-- test: B: Stripe tech: Salesforce + NetSuite (Stripe job post; own connectors page ignored) -> 2, each vendor with its URL | 3: ramisun-style integration consultant page rejected | 3: vendor customer story accepted; third-party page naming the company rejected | 3: job board page needs the company name in the title | 0.8.1: own docs site and app/connector pages -> tech_gaps not detected | B: salesforce.com tech_gaps counts SAP but never Salesforce itself -->

Pages from the tech AND hiring searches (dedup by URL) count only when `pageKind` is: "own site" (host is the domain
or a subdomain, excluding partner/integration/connector/marketplace/apps paths, `*-apps|integrations|connectors|plugins|extensions` path segments, and partner/docs/developer/support/help/api/community subdomains);
"job posting" (greenhouse, lever, ashby, myworkdayjobs, smartrecruiters, workable, or linkedin.com/jobs, with a subject
word in the title); or "vendor customer story" (listed vendor host, path containing customer/case-stud/success-stor,
subject word in title). Ten vendors are matched by regex in title+snippet; vendors equal to the company itself never
count. Trusted-or-not Clay `technologies` also count. Strength = min(3, vendor count); `vendors` lists
`{vendor, url, via}`. Both tech and hiring searches failed: not_available. Else nothing: not_detected.

#### Scenario: Own connector page
- **WHEN** the only NetSuite mention is on `docs.stripe.com/use-stripe-apps/netsuite/overview`
- **THEN** tech_gaps is `not_detected` with `vendors: []`

### Requirement: News, traffic and headcount rules
<!-- id: signals-detect.dwl.news_traffic_headcount -->
<!-- enforced: dw/signals-detect.dwl (newsRule, traffic, growthRule) -->
<!-- test: B: Stripe news: 3 dated in 90 days (200-day-old and undated ignored) -> strength 1 (0.9.1: mentions are not an event) | B: website_traffic always not_available with a reason | B: headcount_growth not_available (no Clay field) | B: headcount_growth from a Clay growth figure if present (12% -> 2) | B: old news ignored -> news not_detected -->

`news_mentions` SHALL be detected with strength exactly 1 when at least one news result is about us and dated 0-90 days
old (newest first, dedup URL); not_available if the news search failed; else not_detected. `website_traffic` MUST
always be not_available, strength 0. `headcount_growth` is not_available unless Clay `headcount_growth` is a number:
>=20 -> 3, >=10 -> 2, >0 -> 1 (detected), else not_detected 0. Note: this field reads `p.headcount_growth` without the
`trusted` check used by funding.

#### Scenario: Undated news
- **WHEN** the news results are one 200-day-old item and one undated item
- **THEN** news_mentions is `not_detected`

### Requirement: Rules summary
<!-- id: signals-detect.dwl.summary -->
<!-- enforced: dw/signals-detect.dwl, dw/signals-ai-merge.dwl -->
<!-- test: B: summary counts + top 3 by strength | B: empty results -> not_detected (traffic/headcount not_available), 0 detected -->

The result SHALL be `{signals, summary}` with `summary.detected_count` = number detected, `total_strength` = sum of all
six strengths (0-18), `top_signals` = up to 3 detected names ordered by strength desc, ties in fixed order.

#### Scenario: Empty searches
- **WHEN** all four searches succeed with no results and Clay has nothing
- **THEN** statuses are not_detected x3, not_available, not_detected, not_available and detected_count is 0

### Requirement: AI reader runs only when enabled and there is something to read
<!-- id: signals-ai.xml.aria-signals-ai-read.gate -->
<!-- enforced: signals-ai.xml:aria-signals-ai-read; config/cloud.yaml ai.signals -->
<!-- test: none -->

`aria-signals-account` (tool and HTTP paths) SHALL call the AI reader after the rules; Discover does not. The reader
MUST run only when `ai.signals.mode` (default "ai") trimmed/lower-cased equals "ai" AND `ai.gateway.apiKey` is non-empty;
otherwise `ai_reader.status` = "off". If there are no candidates, status = "no_results" and no model call is made.
Model = `ai.signals.model`, else `ai.model`, else `nvidia/nemotron-3.5-lightning-free`; max_tokens 1200; thinking
disabled unless `ai.signals.reasoning` = "on"; HTTP timeout `ai.signals.timeoutMs` (15000 in cloud.yaml).

#### Scenario: Mode rules
- **WHEN** `ai.signals.mode` is "rules"
- **THEN** no model call is made, `ai_reader.status` is "off" and every signal has `method: "rules"`

### Requirement: AI candidates are built by Mule, not the AI
<!-- id: signals-ai-candidates.dwl -->
<!-- enforced: dw/signals-ai-candidates.dwl -->
<!-- test: 0.8.1 ai candidates: only about-us results inside their window, numbered R1.. -->

Candidates SHALL be pooled in order funding (dated, 0-365 days), news (dated, 0-90 days), hiring (no date filter),
filtered to "about us" (same substring test as the rules) with a string URL, deduplicated by URL, capped at 12, and
numbered R1..Rn with `{id, search, title (200 chars), snippet (500 chars), url, date, age_days}`. Also returned:
`isPublic` (trusted Clay type contains "public") and `company` (trusted Clay name, else domain). Tech results are never
candidates.

#### Scenario: Unrelated and stale results
- **WHEN** funding has a 20-day Acme result, a 500-day Acme result and an unrelated 5-day result
- **THEN** only the 20-day result becomes a funding candidate

### Requirement: AI request asks for classification plus exact quotes
<!-- id: signals-ai-request.dwl -->
<!-- enforced: dw/signals-ai-request.dwl -->
<!-- test: 0.9.2 ai request: builds, shows the $50M example, lists the numbered results -->

The request SHALL be an Anthropic Messages body (temperature 0, stream false) POSTed to the Vercel gateway
`/v1/messages`. The system prompt asks for ONE JSON object `{findings: [{result, type, quote, amount}]}` with types
`funding` (THIS company raised money; not investors, stock moves, IPO), `hiring`, `event` (concrete recent business
event), quote copied exactly from the result's title or snippet (12-200 chars), amount only if it appears in the quote,
at most one finding per result. The user message contains the company, domain and the candidates' `{id, title, snippet, date}` only
(no URLs).

#### Scenario: Dollar sign in example
- **WHEN** the request is built
- **THEN** the system text contains `$50M or null` and the build does not fail with MULE:EXPRESSION

### Requirement: Quote verification against the search snippet
<!-- id: signals-ai-verify.dwl -->
<!-- enforced: dw/signals-ai-verify.dwl -->
<!-- test: 0.8.1 ai verify: exact quotes pass (funding, event, hiring) with the source URL attached by Mule | 0.8.1 ai verify: a paraphrased (not word-for-word) quote is rejected | 0.8.1 ai verify: an amount that is not in the quote is rejected | 0.8.1 ai verify: an unknown result id is rejected | 0.8.1 ai verify: funding for a public company is rejected | 0.8.1 ai verify: a non-JSON answer gives ok false and nothing verified -->

Only on HTTP 200 the system SHALL parse the substring from the first `{` to the last `}` of the reply text as JSON.
Findings are deduplicated by `result` (first kept) BEFORE checks. A finding is verified only if, in order: its
`result` id is one of the candidates; `type` is funding|hiring|event; the normalised quote (lower case, curly quotes
straightened, whitespace collapsed, trimmed) is 12-220 chars; it is a substring of the normalised candidate
`title + " " + snippet` (the Exa `content` cut to 500 chars) - no web page is fetched; for funding: company not public,
`age_days` non-null and <= 365, and a non-"null" amount (leading `$` stripped, normalised) is a substring of the quote;
for event: `age_days` non-null and <= 90. Hiring has no date check. There is no check that the quote names the company
(entity check is only the candidate "about us" substring filter). Verified items carry Mule's `url`, `date`,
`age_days`, `search` from the candidate. Output `{ok: parse succeeded, verified, rejected: [{result, type, reason}]}`.

#### Scenario: Paraphrase
- **WHEN** the AI quotes "Acme Robotics raised fifty million dollars" for R1 whose snippet says "$50M"
- **THEN** it is rejected with reason "quote not found word for word in the source"

#### Scenario: Unreadable answer
- **WHEN** the reply text is "I think they raised money"
- **THEN** the result is `{ok:false, verified:[], rejected:[]}` and status becomes "failed" with reason `unreadable_answer_stop_<stopReason>`

### Requirement: AI failures leave the rules in charge
<!-- id: signals-ai.xml.aria-signals-ai-read.errors -->
<!-- enforced: signals-ai.xml:aria-signals-ai-read (try / choice on aiReadStatus) -->
<!-- test: none -->

All gateway statuses are accepted by the HTTP validator. A non-200 SHALL set status "failed" and reason
`provider_status_<code>[_<errorType>]`. Any thrown error (timeout, connectivity, expression) SHALL be caught: status
"failed", reason `<namespace>:<identifier>`, WARN log with identifier only. In every case the merge still runs.
A 200 whose JSON parses (even with no `findings` array) is status "used".

#### Scenario: Rate limited
- **WHEN** the gateway returns 429 with error type `rate_limit_error`
- **THEN** `ai_reader` is `{status:"failed", reason:"provider_status_429_rate_limit_error", verified:0, rejected:[]}` and rule strengths are unchanged

### Requirement: Merge verified findings into the rule signals
<!-- id: signals-ai-merge.dwl -->
<!-- enforced: dw/signals-ai-merge.dwl -->
<!-- test: 0.8.1 ai merge: verified funding (20 days) upgrades not_detected -> strength 3, method ai_verified, quote kept | 0.8.1 ai merge: AI never lowers a signal (rules hiring 3 > AI hiring 1 stays rules) | 0.8.1 ai merge: one verified event raises news 1 -> 2; summary recomputed; audit trail present | 0.8.1 ai merge: AI failed -> rules unchanged, every signal method rules -->

The merge ALWAYS runs. Verified findings sorted by age (null = 9999): funding -> `funding` strength 3 if newest
age <= 90 else 2, with `quote` and `amount`; hiring -> `hiring_surge` strength min(3, count); event ->
`news_mentions` strength 2 for one event, 3 for 2+. The AI version replaces the rule signal only when its strength is
strictly greater; otherwise the rule signal is kept with `method: "rules"`. Replaced signals have `method:
"ai_verified"`, status detected, Mule's URL/date. tech_gaps, website_traffic and headcount_growth are always rules.
Summary is recomputed as in the rules; `ai_reader = {status, reason?, verified: count, rejected: [...]}`.

#### Scenario: One verified hiring finding
- **WHEN** rules give hiring_surge strength 1 and one hiring finding is verified
- **THEN** AI strength 1 is not greater, so hiring_surge stays rules (a single verified hiring quote never changes the result unless rules were 0)

### Requirement: Account context and tool result
<!-- id: account-with-signals.dwl / signals-tool-result.dwl -->
<!-- enforced: dw/account-with-signals.dwl, dw/signals-tool-result.dwl, signals.xml:aria-tool-buying-signals -->
<!-- test: B: account context signals slot filled | B: tool result has signals, summary, sources from detected signals | B: buying_signals recorded: tools_used + sources, model sees signals -->

`vars.account.signals` SHALL be replaced by the signal result. The `buying_signals` tool payload is `{domain, company
(Clay name if found else null), signals, summary, ai_reader?, clay_error?, match_warning?, data_note, sources}` where
`sources` is the distinct string `source_url` of all six signals (including undetected ones that have one).
The domain comes from `vars.toolCall.query`, already checked by validate-tool-calls.dwl.

#### Scenario: Tool call
- **WHEN** the AI calls buying_signals for stripe.com
- **THEN** the payload has six signals and a deduplicated sources list including `https://stripe.com/jobs/search`

### Requirement: POST /api/v1/signals validation and configuration errors
<!-- id: signals.xml.aria-signals-http.validate -->
<!-- enforced: signals.xml:aria-signals-http / dw/icp-batch-validate.dwl (maxDomains 5) -->
<!-- test: B: signals batch: 0 / 6 domains -> INVALID_REQUEST "1 to 5" | B: signals batch: dupes removed, bad listed, 5 ok (503 paths: none) -->

The body MUST be JSON `{"domains": [...]}` with 1-5 entries; each is trimmed, lower-cased, stripped of http(s)://,
www. and path, and must match the domain regex (<= 253 chars). Errors: 400 `INVALID_REQUEST` (missing list or wrong
count) or 400 `INVALID_DOMAIN` with `invalid` (entries cut to 60 chars), each with `correlation_id`. Duplicates are
removed keeping first order. Then 503 `CLAY_NOT_CONFIGURED` if `clay.apiKey` is blank, else 503
`SEARCH_NOT_CONFIGURED` if `search.apiKey` is blank. Note: the AI gateway key is not required here.

#### Scenario: Too many domains
- **WHEN** the body has 6 domains
- **THEN** 400 `{error:"INVALID_REQUEST", message:"domains must hold 1 to 5 entries."}`

### Requirement: Batch runs domains in sequence under a 180-second budget
<!-- id: signals.xml.aria-signals-http.batch -->
<!-- enforced: signals.xml:aria-signals-http (foreach, signalsStartMs) / dw/signals-add-result.dwl, dw/signals-batch-response.dwl -->
<!-- test: B: batch rows: Stripe ok; salesforce mismatch warned but signals kept; skipped row | B: batch response shape (time-budget branch itself: none) -->

Domains SHALL be processed one at a time. A domain is started only if fewer than 180 000 ms have elapsed since the
batch began; otherwise its row gets `error: {code: "SKIPPED_TIME_BUDGET", reason: "time_budget"}` and empty signals/
default summary. Each row: `{domain, company, signals, summary, ai_reader?, clay_error?, match_warning?, error?}`.
The 200 reply is `{results, exa_calls, data_note, correlation_id}`. Unexpected errors SHALL return 500
`{error: "INTERNAL_ERROR", error_type, correlation_id}` with a single-line description of at most 300 chars logged.

#### Scenario: Clay mismatch in a batch
- **WHEN** salesforce.com returns a Clay profile with a match_warning
- **THEN** its row has `company: null`, `match_warning`, and six signals still computed from domain-based searches

### Invariant: Six signals in fixed order with a bounded strength
<!-- enforced: dw/signals-detect.dwl, dw/signals-ai-merge.dwl -->
<!-- test: B: six signals in fixed order with all fields -->

Every signal result has exactly six entries in the order funding, hiring_surge, tech_gaps, website_traffic,
news_mentions, headcount_growth, each with `signal, status (detected|not_detected|not_available), strength 0-3,
evidence (<= 200 chars), source_url, as_of, rule` (tech_gaps also `vendors`; after the AI reader also `method`).
not_available always has strength 0.

### Invariant: The AI can only raise a signal, never lower or remove one
<!-- enforced: dw/signals-ai-merge.dwl (pick) -->
<!-- test: 0.8.1 ai merge: AI never lowers a signal (rules hiring 3 > AI hiring 1 stays rules) | 0.8.1 ai merge: AI failed -> rules unchanged, every signal method rules -->

Rule strengths are the floor; an AI result is used only with strictly higher strength, and only for funding,
hiring_surge and news_mentions. Strengths for AI results are set by DataWeave, never by the model.

### Invariant: Evidence the AI supplies is limited to verified quotes from Mule's own candidates
<!-- enforced: dw/signals-ai-candidates.dwl, dw/signals-ai-verify.dwl -->
<!-- test: 0.8.1 ai verify: exact quotes pass (funding, event, hiring) with the source URL attached by Mule | 0.8.1 ai verify: an unknown result id is rejected -->

The model never sees or returns URLs; `source_url`, `as_of` and age come from the Mule-built candidate. A quote counts
only if it appears verbatim (after normalisation) in the Exa title+snippet Mule handed out. Verification never
fetches the source page, so the quote is checked against a <= 500-char search snippet, not the article.

### Invariant: Logs carry counts and codes only
<!-- enforced: signals.xml and signals-ai.xml logger expressions -->
<!-- test: none -->

Signal loggers log correlation id, counts, strengths, statuses, error identifiers and short reason codes; none log
the domain, company name, quotes or keys (the 500 handler logs `error.description`, which is not controlled).

<!-- uncertainty: Quotes are verified only against the Exa search snippet/title (web-search-response.dwl keeps `content` cut to 500 chars); no page fetch. Search-engine snippets can be stale or synthesised, so "verified" means "present in the snippet", not "present on the page". -->
<!-- uncertainty: No entity check at verify time: a quote that does not name the company passes if the candidate passed the loose "about us" substring test (domain root or Clay name anywhere in title+snippet+URL, e.g. "stripe" matches "stripes" or a URL path). The AI prompt asks for THIS company but nothing enforces it. -->
<!-- uncertainty: Hiring findings and rule hiring hits have no date check (hiring search candidates are undated-allowed); a verified "hiring" quote from an old page can raise hiring_surge. -->
<!-- uncertainty: Verifier accepts quotes up to 220 normalised chars while the prompt says 12-200; quotes may span the title/snippet join because the source string is title + " " + snippet. -->
<!-- uncertainty: Dedup by result id happens before validation, so a valid second finding on the same result is discarded if the first is invalid. -->
<!-- uncertainty: aiStatus "used" is set whenever the JSON parses, even when it has no findings array; merge comments list statuses used|failed|off but the flow also emits "no_results". -->
<!-- uncertainty: exa_calls adds 4 per domain even when searches failed or the group timed out; skipped domains add 0. -->
<!-- uncertainty: headcount_growth and Clay technologies are read without the "trusted" (no match_warning) check that funding uses. -->
<!-- uncertainty: Discover's bulk scan (discover.xml) uses aria-signals-for-account without the AI reader, so its signals have no `method` or `ai_reader`; README line 14 ("Verifies every quote word for word ... before it counts") holds only for the tool and /api/v1/signals paths. -->
<!-- uncertainty: The candidate text (web content) is sent to the model unfenced; prompt-injection in snippets can only affect which verified quotes are reported, since checks are deterministic. -->
<!-- deferred: tools.xml (aria-tool-web-search internals), clay lookup flows (aria-clay-company-lookup, clay-*.dwl), ask.xml / validate-tool-calls.dwl, discover.xml signal plan (discover-signal-*.dwl), main.xml routing and Client ID Enforcement policy. -->
