// Turning a plain-English description into an ICP proposal.
// Two ways: (1) ask the ARIA AI via POST /api/v1/ask and read back JSON, or
// (2) ARIA's built-in template rules (keyword matching, no AI) when the AI is unavailable.
import {
  COMPANY_TYPE_VALUES, CRITERIA, DEFAULT_WEIGHTS, EMPLOYEE_OPTIONS, FUNDING_OPTIONS, REGIONS, REGION_KEYS, REVENUE_OPTIONS,
  fillOmittedWeights, normalizeWeights, orderedRange, parseRegionKeys, snapDown, cleanWords, templateProposal, weightTotal,
  type CriterionId, type Proposal, type Reasons, type RegionKey, type Weights,
} from "./icp";
import { fmtCount, fmtMoney, unique } from "./utils";

// Industries the template rules can recognise: words to look for -> keywords Mule matches in Clay's "industry".
const INDUSTRIES: { label: string; triggers: string[]; keywords: string[] }[] = [
  { label: "financial services", triggers: ["financ", "bank", "fintech", "capital markets", "wealth", "payments", "lending"], keywords: ["financial services", "financial", "banking", "bank", "capital markets", "fintech", "payments"] },
  { label: "insurance", triggers: ["insur"], keywords: ["insurance"] },
  { label: "healthcare", triggers: ["health", "hospital", "medical", "pharma", "life science", "biotech"], keywords: ["health care", "healthcare", "hospital", "medical", "pharmaceutical", "biotechnology", "life sciences"] },
  { label: "retail", triggers: ["retail", "ecommerce", "e-commerce", "consumer goods", "cpg"], keywords: ["retail", "e-commerce", "consumer goods"] },
  { label: "manufacturing", triggers: ["manufactur", "industrial", "automotive"], keywords: ["manufacturing", "industrial", "automotive"] },
  { label: "telecom", triggers: ["telecom", "telco", "wireless", "carrier"], keywords: ["telecommunications", "telecom", "wireless"] },
  { label: "public sector", triggers: ["government", "public sector", "federal", "state agenc", "municipal"], keywords: ["government", "public sector", "public administration"] },
  { label: "energy & utilities", triggers: ["energy", "utilit", "oil and gas", "oil & gas"], keywords: ["utilities", "energy", "oil & energy"] },
  { label: "education", triggers: ["education", "universit", "school", "edtech"], keywords: ["education", "higher education", "e-learning"] },
  { label: "logistics", triggers: ["logistic", "transport", "shipping", "supply chain"], keywords: ["logistics", "transportation", "supply chain"] },
  { label: "technology", triggers: ["software", "saas compan", "tech compan", "technology compan"], keywords: ["technology", "software", "information technology", "it services", "internet"] },
];

// Enterprise software names the template rules look for.
const TECH = ["salesforce", "sap", "oracle", "workday", "servicenow", "netsuite", "microsoft dynamics", "dynamics 365", "hubspot", "zendesk", "marketo", "snowflake", "shopify", "guidewire"];

function detectIndustries(lower: string) {
  return INDUSTRIES.filter((i) => i.triggers.some((t) => lower.includes(t)));
}

function detectRegions(text: string): { keys: RegionKey[]; global: boolean } {
  const lower = text.toLowerCase();
  const keys = new Set<RegionKey>();
  // Upper-case checks on the original text so the word "us" ("sell to us") is not read as USA.
  if (/\b(US|USA)\b|U\.S\./.test(text) || /united states|north america|canada|american/.test(lower)) keys.add("north_america");
  if (/\bUK\b/.test(text) || /united kingdom|britain|british|england|ireland/.test(lower)) keys.add("uk_ireland");
  if (/\bEU\b/.test(text) || /europe|germany|france|nordic|benelux|dach/.test(lower)) keys.add("eu");
  // "emea" is not a Mule region key; expand to the keys Mule can expand.
  if (/\bemea\b/.test(lower)) ["uk_ireland", "eu", "mea"].forEach((k) => keys.add(k as RegionKey));
  if (/\bapac\b|asia|australia|japan|india|singapore|\banz\b/.test(lower)) keys.add("apac");
  if (/\blatam\b|latin america|south america|brazil|mexico/.test(lower)) keys.add("latam");
  if (/middle east|africa|\bgcc\b|\buae\b|saudi/.test(lower)) keys.add("mea");
  const global = /\b(global|globally|worldwide|anywhere|any region)\b/.test(lower);
  if (global) REGION_KEYS.forEach((k) => keys.add(k));
  return { keys: REGION_KEYS.filter((k) => keys.has(k)), global };
}

type SizeRange = { min: number; max: number | null };

function parseCount(raw: string, k: boolean): number | null {
  const n = parseFloat(raw.replace(/,/g, ""));
  if (Number.isNaN(n)) return null;
  return k ? n * 1000 : n;
}

// Read a size target from the text. If the two ends of a range are inverted (min > max), swap them
// instead of collapsing the range to "any size".
function detectEmployees(lower: string): SizeRange | null {
  const range = lower.match(/(\d[\d,.]*)\s*(k)?\s*(?:-|to|–|—)\s*(\d[\d,.]*)\s*(k)?\s*\+?\s*(employees|staff|people|headcount)/);
  if (range) {
    const a = parseCount(range[1], !!range[2]);
    const b = parseCount(range[3], !!range[4]);
    if (a != null && b != null) {
      const { min, max } = orderedRange(a, b);
      return { min: snapDown(min, EMPLOYEE_OPTIONS), max: max };
    }
  }
  const m = lower.match(/(\d[\d,.]*)\s*(k)?\s*\+?\s*(employees|staff|people|headcount)/);
  if (m) {
    const n = parseCount(m[1], !!m[2]);
    if (n != null) return { min: snapDown(n, EMPLOYEE_OPTIONS), max: null };
  }
  if (/enterprise|large compan|fortune|global 2000|big compan/.test(lower)) return { min: 1000, max: null };
  if (/mid-?market|mid-?size|medium-?sized/.test(lower)) return { min: 200, max: 1000 };
  if (/\bsmb\b|small business|small compan|startup/.test(lower)) return { min: 0, max: 200 };
  return null;
}

function detectMoney(lower: string, options: number[], words: { enterprise: number; mid: number; smb: number }): SizeRange | null {
  const m = lower.match(/\$\s*(\d+(?:\.\d+)?)\s*(b|bn|billion|m|mm|million)\s*(?:-|to|–|—)\s*\$?\s*(\d+(?:\.\d+)?)\s*(b|bn|billion|m|mm|million)\b/);
  if (m) {
    const a = parseFloat(m[1]) * (m[2].startsWith("b") ? 1e9 : 1e6);
    const b = parseFloat(m[3]) * (m[4].startsWith("b") ? 1e9 : 1e6);
    if (!Number.isNaN(a) && !Number.isNaN(b)) {
      const { min, max } = orderedRange(a, b);
      return { min: snapDown(min, options), max };
    }
  }
  const one = lower.match(/\$\s*(\d+(?:\.\d+)?)\s*(b|bn|billion|m|mm|million)\b|(\d+(?:\.\d+)?)\s*(billion|million)\b/);
  if (one) {
    const num = parseFloat(one[1] ?? one[3]);
    const unit = one[2] ?? one[4] ?? "";
    if (!Number.isNaN(num)) return { min: snapDown(num * (unit.startsWith("b") ? 1e9 : 1e6), options), max: null };
  }
  if (/enterprise|fortune|global 2000/.test(lower)) return { min: words.enterprise, max: null };
  if (/mid-?market|mid-?size/.test(lower)) return { min: words.mid, max: null };
  if (/\bsmb\b|small business|startup/.test(lower)) return { min: words.smb, max: null };
  return null;
}

function detectRevenue(lower: string): SizeRange | null {
  const r = detectMoney(lower, REVENUE_OPTIONS, { enterprise: 1_000_000_000, mid: 100_000_000, smb: 0 });
  // "Startup / SMB" is a small-company target (under $10M), not an open-ended "any revenue" band.
  if (r && r.min === 0 && r.max == null && /\bsmb\b|small business|startup/.test(lower)) return { min: 0, max: 10_000_000 };
  return r;
}

function detectFunding(lower: string): SizeRange | null {
  if (!/\bfunding\b|\braised\b|\bseries [a-f]\b|\bventure\b|\bseed round\b/.test(lower)) {
    // Don't reuse a generic "startup" size cue as a funding target unless funding was mentioned.
    const m = lower.match(/\$\s*(\d+(?:\.\d+)?)\s*(b|bn|billion|m|mm|million)\s+(?:in\s+)?(?:total\s+)?funding|funding of\s+\$\s*(\d+(?:\.\d+)?)\s*(b|bn|billion|m|mm|million)/);
    if (!m) return null;
  }
  return detectMoney(lower, FUNDING_OPTIONS, { enterprise: 500_000_000, mid: 100_000_000, smb: 20_000_000 });
}

function detectTech(lower: string): string[] {
  const found = TECH.filter((t) => new RegExp(`\\b${t}\\b`).test(lower));
  if (/\berp\b/.test(lower)) found.push("sap", "oracle", "netsuite", "microsoft dynamics");
  if (/\bcrm\b/.test(lower)) found.push("salesforce", "hubspot", "microsoft dynamics");
  return unique(found);
}

function detectCompanyType(lower: string): string[] {
  const out: string[] = [];
  if (/\bpublic(ly held)? companies\b|\bpublic company\b|\blisted compan/.test(lower)) out.push("public company");
  if (/\bprivately held\b|\bprivate compan|\bprivate equity\b/.test(lower)) out.push("privately held");
  if (/\bnonprofit\b|\bnon-profit\b|\bngo\b/.test(lower)) out.push("nonprofit");
  if (/\bpartnerships?\b/.test(lower)) out.push("partnership");
  if (/\bgovernment agency\b/.test(lower)) out.push("government agency");
  return unique(out);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function emptyReasons(): Reasons {
  const r = {} as Reasons;
  CRITERIA.forEach((c) => (r[c.id] = ""));
  return r;
}

// Template rules, step 1: read the description.
function buildFromDescription(description: string): Proposal {
  const t = templateProposal();
  const lower = description.toLowerCase();
  const inds = detectIndustries(lower);
  const reg = detectRegions(description);
  const emp = detectEmployees(lower);
  const rev = detectRevenue(lower);
  const fund = detectFunding(lower);
  const tech = detectTech(lower);
  const types = detectCompanyType(lower);

  const w: Weights = { ...DEFAULT_WEIGHTS };
  if (inds.length) { w.industry += 5; w.employees -= 5; }
  if (tech.length) { w.tech_stack += 5; w.region -= 5; }
  if (types.length) { w.company_type = Math.max(5, w.company_type + 5); w.region = Math.max(0, w.region - 5); }
  if (reg.global) { w.region = Math.max(0, w.region - 10); w.employees += 5; w.industry += 5; }
  const weights = fillOmittedWeights(w, {
    employees: true, industry: true, revenue: true, funding: true, region: true,
    tech_stack: tech.length > 0 || (t.techKeywords?.length ?? 0) > 0,
    company_type: types.length > 0,
  });

  const industriesHigh = inds.length ? unique(inds.flatMap((i) => i.keywords)) : t.industriesHigh;
  const industriesPartial = t.industriesPartial.filter((k) => !industriesHigh.includes(k));
  const regions = reg.keys.length ? reg.keys : t.regions;
  const minEmployees = emp ? emp.min : t.minEmployees;
  const maxEmployees = emp ? emp.max : t.maxEmployees;
  const minRevenueUsd = rev ? rev.min : t.minRevenueUsd;
  const maxRevenueUsd = rev ? rev.max : t.maxRevenueUsd;
  const minFundingUsd = fund ? fund.min : t.minFundingUsd;
  const maxFundingUsd = fund ? fund.max : t.maxFundingUsd;
  const techKeywords = tech.length ? unique([...tech, ...t.techKeywords]) : t.techKeywords;
  const companyTypes = types;
  const fromYou = " (from your description)";
  const fromTpl = " (template default)";

  const sizeText = (min: number, max: number | null | undefined, kind: "employees" | "revenue" | "funding") => {
    if (min === 0 && (max == null || max === 0)) {
      return kind === "employees" ? "companies of any size (partial credit)" : kind === "funding" ? "any funding (partial credit)" : "any revenue (partial credit)";
    }
    if (kind === "employees") return max ? `${fmtCount(min)}-${fmtCount(max)} employees` : `${fmtCount(min)}+ employees`;
    const fmt = fmtMoney;
    const noun = kind === "funding" ? "total funding" : "revenue";
    return max ? `${fmt(min)}-${fmt(max)} ${noun}` : `${fmt(min)}+ ${noun}`;
  };

  const reasons: Reasons = {
    ...emptyReasons(),
    employees: `Targets ${sizeText(minEmployees, maxEmployees, "employees")}${emp ? fromYou : fromTpl}. Adjacent sizes get partial credit; a min-0 "any size" band never gets full points.`,
    industry: inds.length
      ? `High fit for ${inds.map((i) => i.label).join(", ")}${fromYou}. Industry gets a little extra weight because you named it.`
      : "No industry named, so the starter template's industry list is used (finance, insurance, healthcare, retail, manufacturing, telecom, public sector).",
    revenue: `Targets ${sizeText(minRevenueUsd, maxRevenueUsd, "revenue")}${rev ? fromYou : fromTpl}. Funding is scored separately.`,
    funding: `Targets ${sizeText(minFundingUsd ?? 0, maxFundingUsd, "funding")}${fund ? fromYou : fromTpl}. This is its own criterion, not a stand-in for revenue.`,
    region: reg.global
      ? "You sell globally, so region carries little weight."
      : `Headquartered in ${regions.map((k) => REGIONS[k].label).join(", ")}${reg.keys.length ? fromYou : fromTpl}.`,
    tech_stack: tech.length
      ? `You mentioned ${tech.slice(0, 4).join(", ")}, so existing enterprise SaaS gets extra weight. Clay rarely has this data.`
      : "Software they already run can hint at fit, but Clay rarely has this data, so it weighs least.",
    company_type: types.length
      ? `Targets ${types.join(", ")}${fromYou}.`
      : "Not weighted until you pick types such as public or privately held.",
  };

  const name = inds.length ? `${cap(inds[0].label)}${inds.length > 1 ? " & more" : ""} buyers` : "Custom ICP";
  return {
    source: "template", name: name.slice(0, 60), summary: description.trim().slice(0, 300),
    industriesHigh, industriesPartial, regions,
    minEmployees, maxEmployees, minRevenueUsd, maxRevenueUsd, minFundingUsd, maxFundingUsd,
    techKeywords, companyTypes, weights, reasons,
  };
}

// Words that point at each criterion inside a tweak like "more weight on industry".
const SYN: Record<CriterionId, RegExp> = {
  employees: /\b(size|employees?|headcount|company size)\b/,
  industry: /\b(industry|industries|vertical|verticals|sector|sectors)\b/,
  revenue: /\b(revenue|budget|arr)\b/,
  funding: /\b(funding|raised|venture)\b/,
  region: /\b(region|regions|geo|geography|country|countries|location)\b/,
  tech_stack: /\b(tech|stack|tech stack|saas|crm|erp)\b/,
  company_type: /\b(company type|public company|privately held|private company|nonprofit)\b/,
};

// Template rules, step 2: apply a plain-English tweak to an existing proposal.
function applyTweak(p: Proposal, tweak: string): Proposal {
  const w: Weights = { ...p.weights };
  const changed = new Set<CriterionId>();
  let { industriesHigh, regions, minEmployees, maxEmployees, minRevenueUsd, maxRevenueUsd, minFundingUsd, maxFundingUsd, techKeywords, companyTypes } = p;

  const clauses = tweak.split(/[.;,]|\band\b|\bbut\b/i).map((s) => s.trim()).filter(Boolean);
  for (const clause of clauses) {
    const lower = clause.toLowerCase();
    const ignore = /\b(ignore|drop|remove|exclude|don'?t care|do not care|no weight|skip)\b/.test(lower);
    const more = /\b(more|increase|prioriti[sz]e|emphasi[sz]e|focus|heavier|boost|double|important)\b/.test(lower);
    const less = /\b(less|decrease|reduce|lower|de-?emphasi[sz]e|lighter)\b/.test(lower);
    const targets = CRITERIA.map((c) => c.id).filter((id) => SYN[id].test(lower));
    for (const id of targets) {
      if (ignore) w[id] = 0;
      else if (less) w[id] = Math.max(0, w[id] - 10);
      else if (more) w[id] = w[id] + 10;
      else continue;
      changed.add(id);
    }
    const inds = detectIndustries(lower);
    if (inds.length) {
      const kws = unique(inds.flatMap((i) => i.keywords));
      if (ignore) industriesHigh = industriesHigh.filter((k) => !kws.includes(k));
      else {
        industriesHigh = /\bonly\b/.test(lower) ? kws : unique([...kws, ...industriesHigh]);
        if (more && !targets.includes("industry")) w.industry += 5;
      }
      changed.add("industry");
    }
    const reg = detectRegions(clause);
    if (reg.keys.length && !reg.global) {
      regions = ignore ? regions.filter((k) => !reg.keys.includes(k)) : /\bonly\b/.test(lower) ? reg.keys : unique([...regions, ...reg.keys]);
      changed.add("region");
    }
    const emp = detectEmployees(lower);
    if (emp !== null) { minEmployees = emp.min; maxEmployees = emp.max; changed.add("employees"); }
    const rev = detectRevenue(lower);
    if (rev !== null) { minRevenueUsd = rev.min; maxRevenueUsd = rev.max; changed.add("revenue"); }
    const fund = detectFunding(lower);
    if (fund !== null) { minFundingUsd = fund.min; maxFundingUsd = fund.max; changed.add("funding"); }
    const tech = detectTech(lower);
    if (tech.length && !ignore) { techKeywords = unique([...tech, ...techKeywords]); changed.add("tech_stack"); }
    const types = detectCompanyType(lower);
    if (types.length) {
      companyTypes = ignore ? (companyTypes ?? []).filter((k) => !types.includes(k)) : unique([...(companyTypes ?? []), ...types]);
      if (!ignore && (w.company_type ?? 0) === 0) w.company_type = 5;
      changed.add("company_type");
    }
  }

  if (!changed.size) {
    return {
      ...p,
      notice: `ARIA's template rules couldn't turn "${tweak.slice(0, 80)}" into a change. Try "more weight on industry", "add APAC", "only 1,000+ employees" or "ignore tech stack".`,
    };
  }
  const weights = weightTotal(w) === 100 ? w : normalizeWeights(w);
  const reasons: Reasons = { ...emptyReasons(), ...p.reasons };
  for (const id of Array.from(changed)) reasons[id] = `${reasons[id] ?? ""} Adjusted for your request: "${tweak.slice(0, 80)}".`.trim();
  return {
    ...p,
    source: "template",
    notice: p.source === "ai" ? "The AI was unavailable for this change, so template rules applied it. Unchanged reasons came from the AI." : undefined,
    industriesHigh, regions, minEmployees, maxEmployees, minRevenueUsd, maxRevenueUsd, minFundingUsd, maxFundingUsd, techKeywords, companyTypes, weights, reasons, edited: [],
  };
}

// Template rules: describe -> proposal, or apply a tweak to the previous proposal.
export function templateFromDescription(description: string, tweak?: string, previous?: Proposal | null): Proposal {
  const base = previous ?? buildFromDescription(description || "");
  return tweak && tweak.trim() ? applyTweak(base, tweak.trim()) : base;
}

// The question sent to POST /api/v1/ask. Mule allows at most 2000 characters.
export function buildAiQuestion(description: string, previous?: Proposal | null, tweak?: string): string {
  const head =
    'Do not use any tools. You are setting up an ICP (ideal customer profile) scorer for a B2B seller. Reply with ONLY one JSON object and no other text, in exactly this shape: {"name":"short profile name","summary":"one sentence","industries_high":["lowercase industry keywords"],"industries_partial":["lowercase keywords for partial fit"],"regions":["north_america|uk_ireland|eu|apac|latam|mea"],"min_employees":0|50|200|1000|5000,"max_employees":null|50|200|1000|5000,"min_revenue_usd":0|10000000|100000000|1000000000,"max_revenue_usd":null|10000000|100000000|1000000000,"min_funding_usd":0|20000000|100000000|500000000,"max_funding_usd":null|20000000|100000000|500000000,"tech_keywords":["lowercase software the buyer already uses"],"company_types":["public company"|"privately held"],"weights":{"employees":0,"industry":0,"revenue":0,"funding":0,"region":0,"tech_stack":0,"company_type":0},"reasons":{"employees":"","industry":"","revenue":"","funding":"","region":"","tech_stack":"","company_type":""}}. Weights are whole numbers adding up to 100. Use 0 for a criterion you are not scoring (it will show as Not weighted). If max is less than min, they will be swapped, not treated as any-size. Each reason is one short sentence on why that weight fits this seller.';
  let tail = "";
  if (previous && tweak) {
    const compact = {
      name: previous.name,
      industries_high: previous.industriesHigh.slice(0, 8),
      industries_partial: previous.industriesPartial.slice(0, 5),
      regions: previous.regions,
      min_employees: previous.minEmployees,
      max_employees: previous.maxEmployees ?? null,
      min_revenue_usd: previous.minRevenueUsd,
      min_funding_usd: previous.minFundingUsd,
      tech_keywords: previous.techKeywords.slice(0, 6),
      company_types: (previous.companyTypes ?? []).slice(0, 6),
      weights: previous.weights,
    };
    tail = `\nCurrent proposal: ${JSON.stringify(compact)}\nChange requested: ${tweak.slice(0, 300)}\nReturn the full updated JSON.`;
  }
  const budget = Math.max(150, 2000 - head.length - tail.length - 30);
  return `${head}\nSeller description: ${description.slice(0, budget)}${tail}`.slice(0, 2000);
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const words = (v: unknown) => cleanWords(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const numOrNull = (v: unknown): number | null => {
  if (v == null || v === "" || v === "null") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// Read the AI's answer back into a proposal. Returns null if it isn't usable JSON.
export function parseAiProposal(answer: string): Proposal | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(answer.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const rawW = obj.weights as Record<string, unknown> | undefined;
  if (!rawW || typeof rawW !== "object") return null;
  const asked = {} as Partial<Weights>;
  CRITERIA.forEach((c) => {
    if (rawW[c.id] != null) asked[c.id] = Math.max(0, Math.round(Number(rawW[c.id]) || 0));
  });
  const companyTypes = words(obj.company_types ?? obj.companyTypes);
  const techKeywords = words(obj.tech_keywords);
  const industriesHigh = words(obj.industries_high);
  const industriesPartial = words(obj.industries_partial);
  const emp = orderedRange(Number(obj.min_employees) || 0, numOrNull(obj.max_employees));
  const rev = orderedRange(Number(obj.min_revenue_usd) || 0, numOrNull(obj.max_revenue_usd));
  const fund = orderedRange(Number(obj.min_funding_usd) || 0, numOrNull(obj.max_funding_usd));
  const weights = fillOmittedWeights(asked, {
    employees: true, industry: industriesHigh.length + industriesPartial.length > 0, revenue: true, funding: true,
    region: true, tech_stack: techKeywords.length > 0, company_type: companyTypes.length > 0,
  });
  const sumAsked = Object.values(asked).reduce((a, b) => a + (b ?? 0), 0);
  const rawR = (obj.reasons && typeof obj.reasons === "object" ? obj.reasons : {}) as Record<string, unknown>;
  const reasons = emptyReasons();
  CRITERIA.forEach((c) => (reasons[c.id] = str(rawR[c.id]).slice(0, 300) || (weights[c.id] === 0 ? "Not weighted in this profile." : "The AI did not give a reason for this weight.")));
  const regions = parseRegionKeys(obj.regions);
  return {
    source: "ai",
    notice: sumAsked === 100 || sumAsked === 0 ? undefined : `The AI's weights added up to ${sumAsked}, so ARIA rescaled them to 100 (and filled any omitted criteria that still have a target).`,
    name: str(obj.name).slice(0, 60) || "AI-proposed ICP",
    summary: str(obj.summary).slice(0, 300),
    industriesHigh,
    industriesPartial,
    regions: unique(regions),
    minEmployees: snapDown(emp.min, EMPLOYEE_OPTIONS),
    maxEmployees: emp.max,
    minRevenueUsd: snapDown(rev.min, REVENUE_OPTIONS),
    maxRevenueUsd: rev.max,
    minFundingUsd: snapDown(fund.min, FUNDING_OPTIONS),
    maxFundingUsd: fund.max,
    techKeywords,
    companyTypes,
    weights,
    reasons,
  };
}

// Make a safe copy of a proposal that came from the browser (never trust its shape).
export function sanitizeProposal(v: unknown): Proposal | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const w = (o.weights && typeof o.weights === "object" ? o.weights : null) as Record<string, unknown> | null;
  if (!w) return null;
  const weights = {} as Weights;
  CRITERIA.forEach((c) => (weights[c.id] = Math.max(0, Math.min(100, Math.round(Number(w[c.id]) || 0)))));
  const r = (o.reasons && typeof o.reasons === "object" ? o.reasons : {}) as Record<string, unknown>;
  const reasons = emptyReasons();
  CRITERIA.forEach((c) => (reasons[c.id] = str(r[c.id]).slice(0, 300)));
  const src = o.source === "ai" || o.source === "profile" ? o.source : "template";
  const emp = orderedRange(Number(o.minEmployees) || 0, numOrNull(o.maxEmployees));
  const rev = orderedRange(Number(o.minRevenueUsd) || 0, numOrNull(o.maxRevenueUsd));
  const fund = orderedRange(Number(o.minFundingUsd) || 0, numOrNull(o.maxFundingUsd));
  return {
    source: src,
    name: str(o.name).slice(0, 60) || "Custom ICP",
    summary: str(o.summary).slice(0, 300),
    industriesHigh: words(o.industriesHigh),
    industriesPartial: words(o.industriesPartial),
    regions: parseRegionKeys(o.regions),
    minEmployees: snapDown(emp.min, EMPLOYEE_OPTIONS),
    maxEmployees: emp.max,
    minRevenueUsd: snapDown(rev.min, REVENUE_OPTIONS),
    maxRevenueUsd: rev.max,
    minFundingUsd: snapDown(fund.min, FUNDING_OPTIONS),
    maxFundingUsd: fund.max,
    techKeywords: words(o.techKeywords),
    companyTypes: words(o.companyTypes),
    weights,
    reasons,
    painPoints: Array.isArray(o.painPoints) ? o.painPoints.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 200)).slice(0, 10) : undefined,
  };
}
