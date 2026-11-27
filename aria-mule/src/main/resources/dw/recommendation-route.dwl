%dw 2.0
// AC-080: derive the Route__c value from Action and Relationship on a recommendation.
// Called after action and relationship are resolved; result is stored on ARIA_Recommendation__c.
// Input: vars.crmRequest {action, relationship, ...}
// Output: String — one of cold_outreach | warm_intro | inbound_follow_up | research_only | none
output application/java
var action       = lower(vars.crmRequest.action       default "") as String
var relationship = lower(vars.crmRequest.relationship default "") as String
---
if (action == "contact") (
    if (relationship == "none")              "cold_outreach"
    else if (relationship == "open_opportunity") "warm_intro"
    else if (relationship == "customer")         "warm_intro"
    else if (relationship == "owned_and_active") "warm_intro"
    // AC-151: "opted_out" aligns with crm-relationship.dwl and decision-action.dwl.
    else if (relationship == "opted_out") "none"
    else "cold_outreach"
)
else if (action == "research") "research_only"
else "none"
