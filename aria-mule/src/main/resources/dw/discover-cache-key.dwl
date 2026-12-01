%dw 2.0
// The 1-hour cache key for one discover request: same ICP content + limit + filters + provider + why-line setting = same key.
// (The HTTP endpoint adds AI why lines and the agent tool does not, so they never share a cached answer.)
// Output: text like "discover-<40 hex characters>" (a SHA-1 of those values, so the key stays short).
output text/plain
// Bring in the SHA-1 helper.
import SHA1 from dw::Crypto
// Everything that changes the answer, as one line of JSON.
var basis = write({schema: 2, icp: vars.icp, profile: vars.icpProfile, limit: vars.discoverRequest.limit, filters: vars.discoverRequest.filters, provider: vars.discoverConfig.provider, why: vars.discoverWithWhy default false}, "application/json", {indent: false})
---
// The key.
"discover-" ++ SHA1(basis as Binary {encoding: "UTF-8"})
