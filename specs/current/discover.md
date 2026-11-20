# Current behaviour: discover

> Mined by spec-miner from commit da43dd3 on 2026-11-20. Describes the code as it is, not as it should be.
> Sources: aria-mule/src/main/mule/discover.xml; aria-mule/src/main/mule/main.xml (route only); aria-mule/src/main/resources/config/cloud.yaml (discover/clay blocks);
> dw/discover-validate.dwl, discover-gate.dwl, discover-config.dwl, discover-icp-source.dwl, discover-budget-check.dwl, discover-budget-outcome.dwl,
> discover-budget-update.dwl, discover-provider-error.dwl, discover-provider-outcome.dwl, discover-provider-read.dwl, discover-clay-run-body.dwl,
> discover-candidates.dwl, discover-signal-plan.dwl, discover-rank.dwl, discover-response.dwl, discover-cache-key.dwl, discover-cached-body.dwl,
> discover-why-read.dwl, discover-http-reply.dwl, discover-error-body.dwl, discover-tool-request.dwl, discover-tool-result.dwl; tests/aria-dwtest.py (lines ~565-790).

### Requirement: Two entry points with different limits and why-line settings
<!-- id: discover.xml.aria-discover-http / aria-tool-discover-companies -->
<!-- enforced: main.xml:aria-main-http choice (POST /api/v1/companies/discover); discover.xml:aria-discover-http, aria-tool-discover-companies; dw/discover-tool-request.dwl -->
<!-- test: none (flow wiring); limit cap via 'discover validate: limit 26 / 0 / 2.5 / "5", tool max 5 -> 6, ...' -->

`POST /api/v1/companies/discover` (routed by main.xml, behind the API autodiscovery policies) SHALL run the shared logic with `discoverWithWhy = true` and `discoverMaxLimit = 25`. The agent tool `discover_companies` (ask.xml) SHALL run the same logic with `discoverWithWhy = false` and `discoverMaxLimit = 5`, building the request as `{profileId: toolCall.query, limit: toolCall.limit default 5}`.

#### Scenario: HTTP caller asks for 25
- **WHEN** the HTTP body is `{"profileId":"default","limit":25}`
- **THEN** the request passes validation (max 25) and the reply includes `why_fits` values when the AI step succeeds

#### Scenario: Agent tool asks for 6
- **WHEN** the tool request has `limit: 6`
- **THEN** validation fails with `Field limit must be a whole number from 1 to 5.` (the tool allowlist in validate-tool-calls.dwl also rejects it earlier)

### Requirement: Request body validation
<!-- id: discover-validate.dwl -->
<!-- enforced: discover.xml:aria-discover-run (step discover_validate); dw/discover-validate.dwl -->
<!-- test: 'discover validate: profileId lower-cased, limit default 10, filters tidied ...'; 'discover validate: no filters -> all null'; 'discover validate: limit 26 / 0 / 2.5 / "5", tool max 5 -> 6, bad filters, missing profileId -> 400' -->

The body MUST be a JSON object. `profileId` MUST be non-blank text of at most 40 characters; it is trimmed and lower-cased. `limit` defaults to 10 and MUST be a whole JSON number from 1 to `discoverMaxLimit` (a numeric string is rejected). `filters`, when present, MUST be an object: `regions` a list of at most 30 texts of at most 60 chars (trimmed); `min_employees` a whole number >= 0; `tiers` a list of at most 6 texts of at most 3 chars (upper-cased); `exclude_domains` a list of at most 100 domains, each tidied (trim, lower-case, strip `http(s)://`, `www.`, and anything after `/`) and de-duplicated. Absent filter fields become `null`. Checks run in that order and the first failure's message is returned.

#### Scenario: Tidy filters
- **WHEN** body is `{"profileId":" FinTech ","filters":{"regions":[" us ","Germany"],"min_employees":500,"tiers":["a","B"],"exclude_domains":["https://www.Stripe.com/about","stripe.com","adyen.com"]}}`
- **THEN** result is `{ok:true, profileId:"fintech", limit:10, filters:{regions:["us","Germany"], min_employees:500, tiers:["A","B"], exclude_domains:["stripe.com","adyen.com"]}}`

#### Scenario: Bad filter
- **WHEN** `filters.tiers` is `["GOLD"]`
- **THEN** `{ok:false, message:"filters.tiers must be a list of up to 6 tier names like A or B."}`, which becomes HTTP 400 `INVALID_REQUEST`

### Requirement: Readiness gate before any provider work
<!-- id: discover-gate.dwl -->
<!-- enforced: discover.xml:aria-discover-run (steps discover_icp, gate choice); dw/discover-icp-source.dwl, discover-gate.dwl, discover-config.dwl -->
<!-- test: '0.7.1 fix3: gate: 400 bad body, profile error passes through, 501 unknown provider, 503 no Clay key, null when ready' -->

The saved ICP SHALL be loaded (via `aria-icp-resolve`, by profile name only, never an inline ICP) only when validation passed. The gate MUST return, in this order: 400 `INVALID_REQUEST` with the validation message; the ICP lookup's own status/error/message (defaults 400 `ICP_PROFILE_ERROR`); 501 `PROVIDER_NOT_AVAILABLE` when `discover.provider` (trimmed, lower-cased, default `clay`) is neither `clay` nor `mock`; 503 `CLAY_NOT_CONFIGURED` when the provider is `clay` and `clay.apiKey` is blank. Otherwise it returns null and the flow continues. A refused request logs `refused` and touches neither cache nor budget.

#### Scenario: Unknown profile
- **WHEN** the ICP lookup returns `{ok:false, status:404, error:"ICP_PROFILE_NOT_FOUND"}`
- **THEN** the HTTP reply is 404 with `error: "ICP_PROFILE_NOT_FOUND"`

#### Scenario: Clay key missing
- **WHEN** provider is `clay` and `clay.apiKey` is unset
- **THEN** HTTP 503 `CLAY_NOT_CONFIGURED`; no Clay call is made

### Requirement: ICP mapped to a Clay search query
<!-- id: discover-clay-query.dwl -->
<!-- enforced: discover.xml:aria-discover-run (step discover_map_query); dw/discover-clay-query.dwl (behaviour taken from tests; script not read line by line) -->
<!-- test: 'discover clay query (default ICP): ...'; 'discover clay query: caps 10 industries / 30 countries, US aliases collapse to one'; 'discover clay query: regions + min_employees from filters override the ICP; quotes/= stripped'; 'discover clay query: unmapped industry keywords reported, never guessed; min_employees 0 drops the size clause' -->

The query SHALL be `select from companies where (industry = ... or ...)` with Clay industry names from the ICP (at most 10), a headquarters-country clause (at most 30 countries, US aliases collapsed), and `estimated_employee_count >= N`, where N defaults to the smallest ICP size band with points. `filters.regions` and `filters.min_employees` override the ICP; `min_employees: 0` drops the size clause; `"` and `=` are stripped from region text. ICP industry keywords with no Clay mapping are reported in `unmapped_industry_keywords`, never guessed.

#### Scenario: Region filter with injection attempt
- **WHEN** `filters.regions` is `["uk","germany","Fr\"ance) or (1=1"]` and `min_employees` 250
- **THEN** `used.countries` is `["United Kingdom","Germany","France) Or (11"]` and the query ends with `estimated_employee_count >= 250`

### Requirement: One-hour reply cache
<!-- id: discover.xml.aria-discover-run cache -->
<!-- enforced: discover.xml:ARIA_Discover_Cache (persistent=false, maxEntries 200, TTL 1 h), os:retrieve (step discover_cache_read), os:store (step discover_cache_write); dw/discover-cache-key.dwl, discover-cached-body.dwl -->
<!-- test: 'discover cache key: stable, differs by limit, provider and why-line setting (HTTP vs agent tool)'; 'cached body: success outcome; same results, meta cached true, clay_results_used 0, single meta key'; 'cached body (0.7.1): unreadable cache text -> empty results, still valid'; store/retrieve wiring: none -->

The cache key SHALL be `"discover-" ++ SHA1(json{icp, profile, limit, filters, provider, why})`. On a non-empty hit the flow MUST return 200 with the cached `results` and the cached `meta` with `cached: true`, `clay_results_used: 0` and the current `correlation_id`, and MUST NOT check the budget or call the provider. On a miss, only a successful scored reply is stored (errors are never cached). The store is in-memory (lost on restart) and holds at most 200 entries.

#### Scenario: Repeat request within an hour
- **WHEN** the same ICP, profile, limit, filters, provider and why setting are requested twice within 1 hour
- **THEN** the second reply has `meta.cached: true`, `meta.clay_results_used: 0`, the same `results`, and no Clay call or budget change

#### Scenario: HTTP and tool do not share entries
- **WHEN** the HTTP route and the agent tool ask for the same profile and limit
- **THEN** their keys differ (why setting differs), so neither reuses the other's reply

### Requirement: Clay results budget guard (Clay only)
<!-- id: discover-budget-check.dwl -->
<!-- enforced: discover.xml:aria-discover-fresh (step discover_budget, key "discover-usage" in persistent ARIA_Clay_Budget); dw/discover-budget-check.dwl, discover-budget-outcome.dwl -->
<!-- test: 'budget: fresh store -> ok, allowed 9900 ...'; 'budget: 9890 used -> refuse 25 ...'; "budget: Clay's own remaining (50) wins over our counter ..."; 'budget: window older than 30 days rolls over ...'; 'budget: garbage stored text treated as fresh'; '0.7.1 fix3: budget outcome 429 only for clay; ...' -->

Before any provider call on a cache miss, `allowed = max(0, min(periodBudget - used, clayRemaining?) - reserve)` (defaults 10000 and 100). `used` resets to 0 when the stored window is 30 days old or more, or when the stored text is missing/unreadable. Clay's own `remaining` counts only if seen within 30 days. When `limit > allowed` and the provider is `clay`, the reply MUST be 429 `CLAY_BUDGET_EXHAUSTED` with a message stating `allowed`, the reserve, and Clay's `resets_at` when known; the event logs `budget_refused` at WARN. For `mock` the check runs but never refuses.

#### Scenario: Nearly used up
- **WHEN** stored `used` is 9890 in a window 1 day old, budget 10000, reserve 100, limit 25
- **THEN** `allowed` is 10 and the reply is 429 `CLAY_BUDGET_EXHAUSTED` with "Ask for a smaller limit" in the message

### Requirement: Budget counter update after a successful Clay search
<!-- id: discover-budget-update.dwl -->
<!-- enforced: discover.xml:aria-discover-fresh (step discover_budget_update, os:store "discover-usage"); dw/discover-budget-update.dwl, discover-budget-text.dwl (not read) -->
<!-- test: 'budget update: used += results returned, Clay snapshot saved with seen_at'; store wiring: none -->

Only when the provider is `clay` and `providerResult.ok` is true, the stored counter SHALL become `{window_start, used: used + resultsReturned, clay: <quota snapshot with seen_at = now> or previous snapshot}`. Failed Clay calls, mock runs and cache hits MUST NOT change the counter.

#### Scenario: Seven results returned
- **WHEN** a fresh window and Clay returns 7 rows with quota remaining 9880
- **THEN** the stored counter has `used: 7` and `clay.remaining: 9880`

### Requirement: Clay provider calls and error mapping
<!-- id: discover.xml.aria-company-search-provider -->
<!-- enforced: discover.xml:aria-company-search-provider; dw/discover-clay-run-body.dwl, discover-provider-error.dwl, discover-provider-outcome.dwl, clay-error-kind.dwl and clay-read-search.dwl (not read) -->
<!-- test: 'provider error: 402 -> 429 CLAY_QUOTA_EXCEEDED, 400 -> 502 PROVIDER_QUERY_REJECTED (Clay message), 401 -> PROVIDER_AUTH_FAILED, 429 -> PROVIDER_RATE_LIMITED, 500 -> PROVIDER_ERROR, timeout/unreachable -> PROVIDER_UNAVAILABLE'; 'clay read id ok' / 'clay read id unsafe -> null'; HTTP sequencing: none -->

For `clay` the flow SHALL POST `/public/v0/search/query-mode` (15 s timeout) with header `clay-api-key`, then, only on status 200 with a usable search id, POST `/public/v0/search/query-mode/{searchId}/run` with `{limit}` (20 s timeout). Every HTTP status is read by the flow, not raised. Failures map to: timeout/unreachable -> 502 `PROVIDER_UNAVAILABLE`; no search id -> 502 `PROVIDER_ERROR`; 401/403 -> 502 `PROVIDER_AUTH_FAILED`; 402 -> 429 `CLAY_QUOTA_EXCEEDED` (with Clay's message, max 300 chars); 400 -> 502 `PROVIDER_QUERY_REJECTED` (with Clay's message); 429 -> 429 `PROVIDER_RATE_LIMITED`; anything else -> 502 `PROVIDER_ERROR`. A provider failure logs `provider_failed` at WARN and becomes the reply.

#### Scenario: Clay rejects the query
- **WHEN** call 1 returns 400 with `{"message":"Unknown field size"}`
- **THEN** HTTP 502 `PROVIDER_QUERY_REJECTED` whose message contains "Unknown field size"; call 2 is not made

### Requirement: Provider reply reading is shape-tolerant
<!-- id: discover-provider-read.dwl -->
<!-- enforced: dw/discover-provider-read.dwl -->
<!-- test: 'provider read: Clay run reply -> rows, resultsReturned, quota'; '0.7.1 fix3: partial/variant fields ... normalised'; '0.7.1 fix3: bare list and data.items variants read too'; '0.7.1 fix3: Clay ran a people search -> PROVIDER_ERROR, not fake companies'; '0.7.1 fix3: unreadable provider body -> ok with 0 rows ...' -->

Rows SHALL be read from the first present of: a bare list, `data`, `data.results`, `data.items`, `results`, `companies`, `records`, `items`; non-object rows are dropped. Each field takes the first non-blank of several aliases (e.g. domain from `domain|website|website_url|url|company_domain|companyDomain`). Quota comes from `period_quota|quota|periodQuota` or is null. A reply with `source_type: "people"` MUST be 502 `PROVIDER_ERROR` with no rows. An unreadable body MUST yield `ok: true` with 0 rows (an empty 200 reply, not an error).

#### Scenario: People search
- **WHEN** Clay's run reply has `source_type: "people"`
- **THEN** HTTP 502 `PROVIDER_ERROR` "Clay ran the query as a people search, not a company search."

### Requirement: Mock provider
<!-- id: discover.xml.aria-company-search-provider mock -->
<!-- enforced: discover.xml (provider == 'mock'); dw/discover-mock-load.dwl (not read), resources/mock/clay-discover-mock.json -->
<!-- test: 'provider read: mock fixture has no quota'; 'candidates: no-domain row dropped, www stripped, exact exclude_domains match dropped, mock labelled' -->

With `discover.provider = mock` the flow SHALL read the bundled fixture as if it were a Clay reply, make no Clay call, label every candidate `data_source: "MOCK DATA (not real companies)"`, and skip buying signals (`signals_status: "mock_provider"`).

#### Scenario: Mock run
- **WHEN** provider is `mock`
- **THEN** results come from the fixture, `meta.provider` is `mock`, and the Clay budget counter is unchanged

### Requirement: Candidate list
<!-- id: discover-candidates.dwl -->
<!-- enforced: discover.xml:aria-discover-score-and-rank (step discover_candidates); dw/discover-candidates.dwl -->
<!-- test: 'candidates: no-domain row dropped, ...'; 'candidates: exclude is exact (sub.acme.com kept), duplicates collapsed, capped at limit, index set' -->

Each row's domain SHALL be normalised (lower-case, no scheme, no `www.`, nothing from the first `/ ? # :`, no trailing dots); rows without a valid domain are dropped, duplicates collapse to the first, exact matches of `exclude_domains` are dropped (sub-domains are kept), and the list is cut to `limit`. Each candidate gets `discover_index` (0-based, provider order), text fields capped at 200 chars (description 400), `total_funding_usd` as a number or null, and `sources` = `https://<domain>` plus the LinkedIn URL when present. Counts `dropped_no_domain` and `excluded` are kept for meta.

#### Scenario: Exclusion is exact
- **WHEN** rows have domains `sub.acme.com`, `acme.com`, `WWW.ACME.COM`, `c.io`, limit 2, exclude `["acme.com"]`
- **THEN** candidates are `sub.acme.com` (index 0) and `c.io` (index 1)

### Requirement: Per-company scoring and buying signals
<!-- id: discover.xml.aria-discover-score-and-rank parallel-foreach -->
<!-- enforced: discover.xml parallel-foreach (maxConcurrency ${discover.maxConcurrency} = 3 in cloud.yaml, timeout 120000 ms); dw/icp-score.dwl, discover-signal-plan.dwl, discover-signal-account.dwl (not read), discover-row.dwl (not read); signals.xml (not read) -->
<!-- test: '0.7.1 fix3: signal plan: mock / no key / past limit / run'; 'discover row: real ICP score of a Clay row, top_signals from signals summary'; 'discover row: no signals -> top_signals [] and status kept'; concurrency/timeout/try: none -->

Each candidate SHALL be scored with the ICP rules using the provider row as the profile (no extra Clay lookup). Buying signals (`aria-signals-for-account`) run only when the provider is not `mock`, `search.apiKey` is set, and `discover_index < discover.signalsMax` (default 10); otherwise `signals_status` is `mock_provider`, `not_configured` or `skipped_limit`. A signals failure for one company MUST keep the company with `signals_status: "error"` and no signals.

#### Scenario: Twelfth company
- **WHEN** provider is `clay`, the search key is set, signalsMax is 10, and the candidate has `discover_index` 11
- **THEN** no Tavily searches run for it, `top_signals` is `[]`, `signals_status` is `skipped_limit`

### Requirement: Ranking and tier filter
<!-- id: discover-rank.dwl -->
<!-- enforced: discover.xml (step discover_rank); dw/discover-rank.dwl, discover-rows.dwl (not read) -->
<!-- test: 'rank: score desc, then signal strength desc, unscored last'; 'rank: tiers filter applied after scoring'; '0.7.1 fix3: rank accepts parallel-foreach messages ...'; '0.7.1 fix3: rows guard: ...' -->

Rows SHALL be sorted by score descending (non-numeric scores last), then signal strength descending, then domain ascending. When `filters.tiers` is given, rows whose tier is not in it are removed after scoring and counted in `filtered_by_tier`.

#### Scenario: Tie on score
- **WHEN** b.com and c.com both score 70 with signal strength 2 and 6
- **THEN** c.com ranks before b.com

### Requirement: "Why it fits" lines (HTTP only)
<!-- id: discover.xml.aria-discover-why -->
<!-- enforced: discover.xml:aria-discover-why (POST ARIA_Vercel_Gateway /v1/messages, 45 s); dw/discover-why-request.dwl (not read), read-model-reply.dwl (not read), discover-why-read.dwl -->
<!-- test: 'why request (0.7.1): no tools keys, max_tokens 4000, asks JSON items, forbids new companies'; 'why read: only domains in the list kept, invented company dropped, line capped at 200'; 'why read: garbage reply -> no lines, ai_no_usable_lines, parse code (why_fits null)'; 'why read (0.7.1): prose-wrapped and string-wrapped replies parse'; flow status codes: none -->

The AI SHALL be asked only when `discoverWithWhy` is true and there is at least one ranked row. `meta.why_fits_status` is `skipped` (not asked), `ai_not_configured` (no `ai.gateway.apiKey`), `ai_failed` (non-200 or any error), else the read status `ok` or `ai_no_usable_lines`. Lines are kept only for domains already in the result list (case-insensitive, first wins), trimmed and capped at 200 chars; the JSON object may be fenced, prose-wrapped or string-encoded. A company without a line gets `why_fits: null`.

#### Scenario: AI invents a company
- **WHEN** the AI reply lists `a.com`, `evil.com` and `c.com` (300-char line) and only a.com and c.com are results
- **THEN** `lines` has a.com and c.com only, c.com's line is 200 chars, status `ok`

### Requirement: Success reply shape
<!-- id: discover-response.dwl -->
<!-- enforced: discover.xml (steps discover_reply_meta, _body, _write); dw/discover-meta.dwl (not read), discover-response.dwl, discover-body.dwl (not read) -->
<!-- test: 'discover response: results have EXACTLY domain, company, score, tier, top_signals, why_fits'; 'discover response: why_fits null when AI gave no line; meta has cached false, clay_results_used, provider'; '0.7.1 fix3: EMPTY Clay result -> 200 with results [], ...'; '0.7.1 fix3: odd row values -> ...' -->

The HTTP 200 body SHALL be `{results, meta}` where each result has exactly `domain, company, score, tier, top_signals, why_fits` (score number or null, tier text or null, top_signals text-only list), rows without a text domain are dropped, and `meta` carries `cached: false`, `why_fits_status`, `correlation_id`, `provider`, `clay_results_used`, `counts`, `mapping` and `budget` blocks.

#### Scenario: Clay returns nothing
- **WHEN** Clay's run reply has `data: []`
- **THEN** HTTP 200 with `results: []`, `meta.counts.results: 0`, `meta.why_fits_status: "skipped"`

### Requirement: HTTP error replies
<!-- id: discover-http-reply.dwl -->
<!-- enforced: discover.xml:aria-discover-http (+ on-error-continue ANY); dw/discover-http-reply.dwl, discover-error-body.dwl, discover-error-log.dwl (not read) -->
<!-- test: '0.7.1 fix3: HTTP reply: errors are {error, message, correlation_id}; missing outcome -> 500 INTERNAL_ERROR'; '0.7.1 fix3: HTTP reply on success passes the JSON text through'; error-body/handler: none -->

Error outcomes SHALL be sent as `{error, message, correlation_id}` with the outcome's status. Any unexpected Mule error in the HTTP flow MUST log an ERROR line and answer 500 `INTERNAL_ERROR` with message `Discovery failed unexpectedly at step <step> (<namespace>:<identifier>).` and no request data.

#### Scenario: Unexpected failure while scoring
- **WHEN** an error escapes during step `discover_score`
- **THEN** HTTP 500 `{"error":"INTERNAL_ERROR","message":"Discovery failed unexpectedly at step discover_score (...)","correlation_id":...}`

### Requirement: Agent tool result
<!-- id: discover-tool-result.dwl -->
<!-- enforced: discover.xml:aria-tool-discover-companies (try + on-error-continue ANY); dw/discover-tool-result.dwl -->
<!-- test: 'tool result: companies without why_fits, sources = company sites, no-invent note'; 'tool result: error passes through with empty companies' -->

On success the tool SHALL return `{companies (results without why_fits), meta, data_note, sources: ["https://<domain>"...]}`, where `data_note` tells the agent not to add companies. On any failure, including unexpected errors, it MUST return `{companies: [], error, message, sources: []}` and never break the agent loop. `vars.searchSpec` is cleared afterwards.

#### Scenario: Budget refused for the agent
- **WHEN** the outcome is `{ok:false, error:"CLAY_BUDGET_EXHAUSTED", message:"m"}`
- **THEN** the tool result is `{companies:[], error:"CLAY_BUDGET_EXHAUSTED", message:"m", sources:[]}`

### Invariant: Companies come only from the provider
<!-- enforced: discover-candidates.dwl (only provider rows), discover-why-read.dwl (lines only for listed domains), discover-tool-result.dwl (data_note) -->
<!-- test: 'why read: only domains in the list kept, invented company dropped, line capped at 200'; 'tool result: companies without why_fits, ...' -->

Every result domain originates from a provider row (Clay or the labelled mock); the AI only adds text to existing rows and cannot add, remove or reorder companies.

### Invariant: Every HTTP error body has error, message and correlation_id
<!-- enforced: dw/discover-http-reply.dwl -->
<!-- test: '0.7.1 fix2: dw-built HTTP error bodies include correlation_id'; '0.7.1 fix3: HTTP reply: errors are {error, message, correlation_id}; ...' -->

No discover HTTP error leaves without the flat `{error, message, correlation_id}` shape.

### Invariant: Secrets and company data stay out of logs and config reads
<!-- enforced: dw/discover-config.dwl (keys reduced to set/not-set booleans); dw/discover-log.dwl (not read in full) -->
<!-- test: '0.7.1 fix3: provider log line has shape facts ... but no company data'; '0.7.1 fix3: every log event works with no vars at all' -->

`clay.apiKey`, `ai.gateway.apiKey` and `search.apiKey` are only read as headers or as "is it set" booleans; log lines carry shape facts and counts, not company names or domains.

### Invariant: Optional enrichments never fail the reply
<!-- enforced: discover.xml try blocks around aria-signals-for-account and the why request -->
<!-- test: none -->

A failure in one company's buying signals or in the "why it fits" AI call degrades that part (`signals_status: "error"`, `why_fits_status: "ai_failed"`) and the reply is still 200.

### Invariant: Mock runs never touch the Clay budget
<!-- enforced: discover-budget-outcome.dwl (refuses only for clay); discover.xml budget update guarded by provider == 'clay' -->
<!-- test: '0.7.1 fix3: budget outcome 429 only for clay; ...' (update guard: none) -->

With provider `mock`, discover neither refuses on budget nor increments `discover-usage`.

<!-- uncertainty: Budget check and update are a non-atomic read-then-write on "discover-usage"; concurrent requests can each pass the check and the last write wins, so `used` can be undercounted and the 30-day cap overrun. No lock or test covers this. -->
<!-- uncertainty: Buying signals are limited by discover_index, which is provider order before ranking; with limit > signalsMax (HTTP allows 25 vs default 10) companies past index 10 get no signals, which also changes the signal-strength tiebreak in ranking. Unclear if intended. -->
<!-- uncertainty: Replies with why_fits_status ai_failed / ai_not_configured, and empty result lists, are cached for 1 hour like full replies, so a transient AI failure persists for that hour. -->
<!-- uncertainty: If the parallel-foreach 120 s timeout or icp-score throws, the whole call becomes 500 INTERNAL_ERROR (HTTP) or a tool error; this path has no test. -->
<!-- uncertainty: When Clay call 1 succeeds but call 2 fails (or returns a people search), Clay may have spent quota that discover's counter never records. -->
<!-- uncertainty: filters.tiers accepts any 1-3 char text (e.g. "Z"), which silently filters out every row. -->
<!-- uncertainty: The root README makes no discover claims; nothing to reconcile there. -->
<!-- deferred: dw/discover-clay-query.dwl, discover-meta.dwl, discover-rows.dwl, discover-row.dwl, discover-body.dwl, discover-log.dwl, discover-error-log.dwl, discover-budget-text.dwl, discover-mock-load.dwl, discover-clay-create-body.dwl, discover-signal-account.dwl, discover-why-request.dwl, read-model-reply.dwl, icp-score.dwl, clay-error-kind.dwl, clay-read-search.dwl; mule/icp.xml (aria-icp-resolve), mule/signals.xml, mule/ask.xml (tool dispatch), tools.xml (ARIA_Clay_API config) -->
