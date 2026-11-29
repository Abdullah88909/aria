## Goal

AI pre-filter in discovery drops obvious non-fits before ICP scoring. One model call per discovery request.

### AC-164: Discover filter request DW produces a valid Anthropic request body
- Seller case: Stockwise case 1
- Scenario: 10 candidates in vars.discoverCandidates.candidates; vars.icp has name and pain_points
- Action: discover-filter-request.dwl runs
- Expected: {model, max_tokens:300, messages:[{role:"user", content:"..."}]} where content lists each company as domain|name|industry|employees and asks model to return JSON {keep:[domains...], dropped:[{domain,reason}...]}
- Must not: include API key, company website content, or search results
- Verification: aria-dwtest.py fixture — 3 candidates → all 3 domains in content; max_tokens:300
- Priority: Required
- Status: approved

### AC-165: Discover filter response DW parses keep/drop list with full fallback
- Seller case: Stockwise case 1
- Scenario: model returns {"keep":["lululemon.com"],"dropped":[{"domain":"walmart.com","reason":"Fortune 500 mega-retailer"}]}
- Action: discover-filter-response.dwl runs
- Expected: {filtered:["lululemon.com"], dropped:[{domain,reason}], fallback:false}; domains not in keep AND not in dropped are added to filtered (opt-out model — model must explicitly drop)
- Must not: drop a domain the model did not name in dropped
- Verification: aria-dwtest.py — keep=["a.com"], dropped=["b.com"], input had ["a.com","b.com","c.com"] → filtered=["a.com","c.com"]; malformed JSON → fallback:true, all domains kept
- Priority: Required
- Status: approved

### AC-166: discover.xml calls AI filter after candidates, before scoring; fails safe
- Seller case: none
- Scenario: candidate list ready; anthropic.apiKey set
- Action: aria-discover-score-and-rank runs
- Expected: one POST /v1/messages to Anthropic; candidates replaced with filtered list before parallel-foreach; WARN log records drop count; 5s timeout on AI call
- Must not: fail discovery when AI call fails — on-error-continue restores unfiltered list; must not call filter when key absent
- Verification: mvn package -DskipTests exits 0; live test — Walmart/Forbes absent from mid-market retail results
- Priority: Required
- Status: approved
