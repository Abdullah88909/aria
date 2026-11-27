## Goal

Wire Apollo enrichment and AI analysis into the CRM sync flow so every company a rep syncs gets: Apollo contacts + tech stack added to the scoring context, an AI-generated reason in `What_Would_Change__c`, and a plain-language explanation in `Why_Moved__c`.

**In scope**
- Apollo fetch added to `crm.xml` after signals (gated on `apollo.apiKey`)
- `pipeline-analysis-ai-request.dwl` enriched with contacts + tech stack from the research pack
- `crm.xml` calls `aria-pipeline-analysis-ai`; result populates `pipelineWhatWouldChange` / `pipelineWhyMoved`; `crm-recommendation.dwl` already reads those vars — no change needed there
- DW fixture for the enriched prompt

**Out of scope**
- Changes to the ask-loop path (chat)
- Changing the deterministic rules — AI adds explanation, doesn't replace the rules
- Exa swap (Group 2, separate AC set)

**Risk**: AI call adds latency and cost. Mitigation: `aria-pipeline-analysis-ai` already has 30s timeout and `on-error-continue` — failure leaves `pipelineAnalysis` null, fields stay null (rules mode).

---

### AC-153: Apollo enrichment fetched during CRM sync
- Seller case: Stockwise case 1
- Scenario: `crm.xml` has just received a valid ICP and signals result; `apollo.apiKey` is set
- Action: `crm.xml` calls `aria-tool-apollo-research` with the domain after signals; stores in `vars.pipelineApolloResult`
- Expected: `vars.pipelineApolloResult` contains `{contacts: [...], tech_stack: [...]}` from Apollo; if key absent or Apollo fails, falls back to `{contacts: [], tech_stack: []}` and flow continues
- Must not: Apollo failure block the Recommendation write or the HTTP response
- Verification: `crm.xml` — `aria-tool-apollo-research` call present inside `<try>` with `on-error-continue`; existing DW tests still pass
- Priority: Required
- Status: approved

---

### AC-154: Apollo contacts and tech stack appear in the AI prompt
- Seller case: Stockwise case 1
- Scenario: `pipeline-analysis-ai-request.dwl` receives a pack with `contacts: [{name, title}]` and `tech_stack: ["Shopify", "NetSuite"]`
- Action: DW builds the model request
- Expected: user message includes a "Contacts" section listing up to 3 contacts (name + title) and a "Tech stack" section listing up to 10 names; both sections omitted when lists are empty
- Must not: expose email addresses or personal data beyond name and title
- Verification: `aria-dwtest.py` fixture — contacts+tech_stack present → both sections in content; empty lists → neither section in content
- Priority: Required
- Status: approved

---

### AC-155: AI analysis called in CRM sync; output populates Recommendation fields
- Seller case: Stockwise case 1
- Scenario: `crm.xml` has ICP, signals, Apollo results; `anthropic.apiKey` is set
- Action: `crm.xml` assembles minimal research_pack, calls `aria-pipeline-analysis-ai`, reads `vars.pipelineAnalysis`
- Expected: `vars.pipelineWhatWouldChange` ← `vars.pipelineAnalysis.what_would_change`; `vars.pipelineWhyMoved` ← `vars.pipelineAnalysis.reason`; both written to `ARIA_Recommendation__c` by `crm-recommendation.dwl` (unchanged)
- Must not: AI run when `scoring_data_missing == true`; AI failure change the deterministic action
- Verification: existing AC-137 test still passes; new fixture — full research_pack with Apollo data → prompt contains contacts and tech_stack sections
- Priority: Required
- Status: approved
