# Approved seller workflow

Status: approved by Abdullah for implementation. Scope: approved business descriptions through verified accounts, an evidence-based action and human-approved outreach.

| AC | Scenario and action | Expected outcome and regression check |
|---|---|---|
| 180 | Draft a profile from an accelerator-only buyer description. | Preserve membership as required. No funding round without seller evidence. Test both membership-only and explicit later round. |
| 181 | Plan a search using an approved profile. | Claude selects supported retrieval tools. Mule constructs the provider call and preserves mandatory constraints. Test an invalid provider, invented filters and an unavailable planner. |
| 182 | Qualify a company against a requirement outside provider fields. | Inspect source evidence, check company identity and a literal supporting quote. Inconclusive evidence triggers bounded follow-up or Research. Test a wrong domain, an invented quote, a contrary source and budget exhaustion. |
| 183 | Assess an account. | Cite each criterion judgment, total the profile's approved points and persist one assessment. Verify the same score after navigation. |
| 184 | Review results and correct a decision. | Show one of Contact, Research, Watch or Skip with its reason. A correction with a reason is reflected in the shortlist, account and Ask context and preserves the original evidence. |
| 185 | Approve and dispatch an outreach record, edit it, or receive a reply. | Bind approval to the reviewed content and recipient. Concurrent attempts have at most one winner. Ambiguous delivery is reconciled. A matched reply holds outstanding follow-ups. Exercise synthetic contacts only. |

Rollback: existing saved profiles and historical discovery snapshots remain readable. A failed model or provider call cannot authorize outreach. Rolling back must never replay a pending Gmail submission.
