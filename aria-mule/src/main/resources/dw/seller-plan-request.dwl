%dw 2.0
output application/json
---
{
  model:p('ai.model'), max_tokens:650, temperature:0,
  system:"Plan company discovery from the approved buyer requirements. Choose clay for its supported company filters or exa for company websites, public directories and evidence-led requirements. Return JSON {provider,focus,reason,verification}. Focus is a short natural-language description of buyers. Verification describes where to find independent evidence for a mandatory condition. Never turn the seller's offer into a buyer condition or invent a round. Do not return SQL, URLs to fetch, or new requirements.",
  messages:[{role:"user",content:write({buyer:vars.icp.intent,approved_filters:vars.clayQuery.used, requested_results:vars.discoverRequest.limit, available_sources:{clay:vars.discoverConfig.clayKeySet,exa:vars.discoverConfig.searchKeySet}},"application/json")}]
}
