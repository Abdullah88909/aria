%dw 2.0
// Can discover run? Returns an error outcome {ok: false, status, error, message}, or null when everything is ready.
// Reads vars.discoverRequest, vars.icpResolve (may be null when the request was bad) and vars.discoverConfig.
output application/java
// Short names.
var req = vars.discoverRequest default {}
// The ICP lookup result.
var icpR = vars.icpResolve default {}
// The settings.
var cfg = vars.discoverConfig default {}
---
// Bad body: 400.
if (not (req.ok default false)) {ok: false, status: 400, error: "INVALID_REQUEST", message: (req.message default "Invalid request.") as String}
// The profile could not be loaded (404 not found, 400 bad name, ...).
else if (not (icpR.ok default false)) {ok: false, status: (icpR.status default 400) as Number, error: (icpR.error default "ICP_PROFILE_ERROR") as String, message: (icpR.message default "The ICP profile could not be loaded.") as String}
// Stop old clients and agent tools before spending credits on a profile with lost buyer requirements.
else if (cfg.provider == "clay" and vars.icp is Object and (vars.icp.coverage == null or isEmpty(trim(vars.icp.intent.buyer default "")))) {ok:false,status:400,error:"ICP_REVIEW_REQUIRED",message:"Review and save the buyer description in Customer profiles before searching. Regenerate this profile once to check its requirements against your description."}
// Unknown provider: 501.
else if (not ((cfg.provider == "clay") or (cfg.provider == "mock"))) {ok: false, status: 501, error: "PROVIDER_NOT_AVAILABLE", message: "No company-search provider is configured (discover.provider must be clay or mock)."}
// Clay without a key: 503.
else if ((cfg.provider == "clay") and isEmpty(vars.icp.intent.stages default []) and not (cfg.clayKeySet default false)) {ok: false, status: 503, error: "CLAY_NOT_CONFIGURED", message: "The Clay key is not set on this server."}
else if (cfg.provider == "clay" and (not isEmpty(vars.icp.intent.stages default [])) and not (cfg.searchKeySet default false)) {ok:false,status:503,error:"SEARCH_NOT_CONFIGURED",message:"Funding-stage discovery requires the company search provider. Check the Exa configuration."}
else if (cfg.provider == "clay" and (not isEmpty(vars.icp.intent.stages default [])) and not (cfg.apolloKeySet default false)) {ok:false,status:503,error:"FUNDING_NOT_CONFIGURED",message:"Funding-stage verification requires Apollo organization enrichment. Check the Apollo configuration."}
// Ready.
else null
