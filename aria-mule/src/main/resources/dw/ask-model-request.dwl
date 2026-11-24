%dw 2.0
// Build the Anthropic Messages API request body, now with the web_search tool.
output application/json
// Is this the last allowed call? Then the model must answer in words, not ask for another search.
// Uses the plan from model-call-plan.dwl when present (it can also end early to stay inside the time budget).
var finalRound = vars.plan.forceFinal default (vars.round > vars.maxToolRounds)
// Is the Clay company_research tool switched on for this request?
var clayOn   = vars.clayEnabled  default false
// AC-123: is Apollo apollo_research switched on?
var apolloOn = vars.apolloEnabled default false
// AC-128: is Maps location_research switched on?
var mapsOn   = vars.mapsEnabled   default false
---
{
  // Which model to use: the ai.model property (default lives in config/cloud.yaml).
  model: p('ai.model'),
  // Upper limit on generated tokens; reasoning models need room to think before answering.
  max_tokens: 2048,
  // Wait for one complete answer instead of streaming it in pieces.
  stream: false,
  // Standing instructions: which tool to use when, and to cite sources.
  system: "You are ARIA, a research assistant. Use the web_search tool when the question needs current or factual information you are unsure about."
    // Company rules only when company_research is switched on.
    ++ (if (clayOn) " For ANY question about a specific company or web domain, FIRST call company_research with the company's web domain (for example stripe.com). If the user gives only a company name, infer its main web domain yourself. Call company_research once per company. Then use web_search only for extra or recent information that company_research did not cover. In your answer, cite both: the Clay company profile and the web results you used."
      // ICP rules: fit questions go to icp_score, which already contains the profile.
      ++ " For questions about whether a company is a good fit, its ICP fit, or how strong a prospect it is, call icp_score with the domain INSTEAD of company_research (icp_score already includes the company profile, so do not call company_research for the same domain). Explain the score using its breakdown, name any missing_data, and say that Clay data can be out of date. If the user names a saved ICP profile, pass it as profile."
      // Buying-signal rules.
      ++ " For questions about buying signals, intent, timing or why now for a company, call buying_signals with the domain (it already includes the company lookup). Explain each signal's status, strength, evidence and date, cite its source_url, and say that not_available means unknown, not negative."
      // Discovery rules (0.7.0).
      ++ " To FIND new companies that fit a saved ICP profile, call discover_companies with the profile name (default for the built-in ICP). Only talk about companies it returns; never add companies of your own." else "")
    // Closing instruction.
    ++ " Base your answer on the tool results and keep it concise.",
  // The tools the model may ask for: web_search, plus company_research when Clay is set up. Mule checks every request anyway.
  tools: [{
    // Tool name the model must use; it must match Mule's allowlist.
    name: "web_search",
    // What the tool does; with Clay on, it also says to try company_research first for companies.
    description: "Search the public web. Returns up to 5 results, each with title, url, and snippet."
      // Extra hint only when company_research exists.
      ++ (if (clayOn) " For a specific company, call company_research first and use web_search only for extra or recent information." else ""),
    // The shape of the input the model must send: one object with a query string.
    input_schema: {
      // The input is a JSON object.
      "type": "object",
      // It has one field.
      properties: {
        // query: the words to search for.
        query: {"type": "string", description: "The search words, at most 300 characters."}
      },
      // query is mandatory.
      required: ["query"]
    }
  }] ++ (if (clayOn) [{
    // Second tool, only when the clay.apiKey property is set.
    name: "company_research",
    // What the tool does and that it should be used FIRST for company questions.
    description: "Look up a company in Clay's company database by its web domain. Use this FIRST for any question about a specific company or domain: name, size, type, industry, HQ location, country, revenue band, total funding in USD, description, LinkedIn. If you only know the company name, infer its main domain (for example Stripe -> stripe.com).",
    // The shape of the input: one object with a domain string.
    input_schema: {
      // The input is a JSON object.
      "type": "object",
      // It has one field.
      properties: {
        // domain: the company's web address without https:// or paths.
        domain: {"type": "string", description: "The company's web domain, like stripe.com (no https://, no path)."}
      },
      // domain is mandatory.
      required: ["domain"]
    }
  }, {
    // Third tool, only when the clay.apiKey property is set.
    name: "icp_score",
    // What the tool does and when to use it.
    description: "Score how well one company fits ARIA's ideal customer profile (likely MuleSoft buyer) from Clay data. Returns score 0-100, tier A-D, a breakdown per criterion (size, industry, revenue, region, tech stack), missing data, and the key company profile fields. Use this for fit / ICP / prospect-quality questions; it already includes the profile, so do not also call company_research for the same domain.",
    // The shape of the input: one object with a domain string.
    input_schema: {
      // The input is a JSON object.
      "type": "object",
      // It has one field.
      properties: {
        // domain: the company's web address without https:// or paths.
        domain: {"type": "string", description: "The company's web domain, like stripe.com (no https://, no path)."},
        // profile: optional saved ICP profile name.
        profile: {"type": "string", description: "Optional saved ICP profile name (lower-case letters, digits, hyphens). Leave out to use the default ICP."}
      },
      // domain is mandatory.
      required: ["domain"]
    }
  }, {
    // Fourth tool, only when the clay.apiKey property is set (web search is always set for /ask).
    name: "buying_signals",
    // What the tool does and when to use it.
    description: "Detect 6 buying signals for one company with fixed rules: funding, hiring_surge, tech_gaps (enterprise SaaS in use), website_traffic (always not_available), news_mentions (last 90 days), headcount_growth. Each has status detected/not_detected/not_available, strength 0-3, evidence, source_url and date. Use it for buying-signal, intent, timing or why-now questions. Uses about 4 web searches.",
    // The shape of the input: one object with a domain string.
    input_schema: {
      // The input is a JSON object.
      "type": "object",
      // It has one field.
      properties: {
        // domain: the company's web address without https:// or paths.
        domain: {"type": "string", description: "The company's web domain, like stripe.com (no https://, no path)."}
      },
      // domain is mandatory.
      required: ["domain"]
    }
  }, {
    // Fifth tool (0.7.0), only when the clay.apiKey property is set.
    name: "discover_companies",
    // What the tool does and when to use it.
    description: "Find new companies that fit a saved ICP profile: searches Clay's company database with the profile's industry, region and size, scores each company with the ICP rules and buying signals, and returns a ranked list (domain, company, score, tier, top_signals). Uses Clay results from a limited budget, so call it once per question.",
    // The shape of the input.
    input_schema: {
      // The input is a JSON object.
      "type": "object",
      // Two fields.
      properties: {
        // profile: the saved ICP profile name.
        profile: {"type": "string", description: "Saved ICP profile name (lower-case letters, digits, hyphens), or default for the built-in ICP."},
        // limit: how many companies.
        limit: {"type": "integer", description: "How many companies to find, 1 to 5 (default 5)."}
      },
      // profile is mandatory.
      required: ["profile"]
    }
  }] else [])
  // AC-123: apollo_research tool — only when apollo.apiKey is set.
  ++ (if (apolloOn) [{
    name: "apollo_research",
    description: "Look up decision-makers, tech stack, and funding for a company by domain. Returns up to 3 contacts (name, title, LinkedIn), the tools they use, and their latest funding round.",
    input_schema: {
      "type": "object",
      properties: {
        domain: {"type": "string", description: "The company's web domain, like stripe.com (no https://, no path)."}
      },
      required: ["domain"]
    }
  }] else [])
  // AC-128: location_research tool — only when maps.apiKey is set.
  ++ (if (mapsOn) [{
    name: "location_research",
    description: "Look up how many physical locations a company has using Google Maps. Returns location count and a sample of addresses. Use this to verify office expansion or multi-site signals.",
    input_schema: {
      "type": "object",
      properties: {
        query: {"type": "string", description: "The company name to search for, at most 300 characters."}
      },
      required: ["query"]
    }
  }] else []),
  // "auto" lets the model choose; on the last round "none" forces a written answer.
  tool_choice: if (finalRound) {"type": "none"} else {"type": "auto"},
  // The whole conversation so far: the question, plus any earlier tool calls and their results.
  // It must be a real list; if it somehow is not, send an empty list (the gateway then answers 400, not a Mule crash).
  messages: if (vars.messages is Array) vars.messages else []
}
