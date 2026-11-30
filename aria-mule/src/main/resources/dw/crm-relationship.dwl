%dw 2.0
// AC-081: derive the relationship type from Salesforce Contact + Opportunity query results.
// Opted-out contact wins; then open Opportunity; else none.
// Input: vars.crmContacts (Contact query), vars.crmOpportunities (Opportunity query)
// Output: {type: "none"|"contact_opted_out"|"open_opportunity", owner: null}
output application/java
var contacts = vars.crmContacts     default []
var opps     = vars.crmOpportunities default []
// Any contact who opted out of email (field absent in some dev orgs — default false).
var optedOut   = not isEmpty(contacts filter ((c) -> (c.HasOptedOutOfEmail default false) == true))
// Any open (not closed) Opportunity.
var hasOpenOpp = not isEmpty(opps)
---
{
  // AC-151: "opted_out" matches decision-action.dwl's canonical rule spec.
  "type": if (optedOut)       "opted_out"
          else if (hasOpenOpp) "open_opportunity"
          else "none",
  owner: null
}
