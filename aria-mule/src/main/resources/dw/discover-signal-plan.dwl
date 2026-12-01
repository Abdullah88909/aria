%dw 2.0
// For one company (vars.candidate): run buying signals or not, and the status to report.
// mock provider -> mock_provider (not real companies); no Tavily key -> not_configured; past discover.signalsMax -> skipped_limit; else run.
output application/java
// The settings.
var cfg = vars.discoverConfig default {}
---
if ((vars.qualification.status default "match") != "match") {run:false, status:"outside_shortlist"}
else if (cfg.provider == "mock") {run: false, status: "mock_provider"}
else if (not (cfg.searchKeySet default false)) {run: false, status: "not_configured"}
else if (((vars.candidate.discover_index default 0) as Number) >= ((cfg.signalsMax default 10) as Number)) {run: false, status: "skipped_limit"}
else {run: true, status: "ran"}
