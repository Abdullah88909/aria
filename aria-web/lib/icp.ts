// The ICP (ideal customer profile) helpers shared by the Setup screen and the server routes.
// A "Proposal" is the friendly, editable form of an ICP. proposalToIcp() turns it into
// the exact JSON layout Mule's icp-validate.dwl accepts (same as icp.json).
import type { Band, Criterion, Group, Icp, ToolUse } from "./types";
import { fmtCount, fmtMoney, unique } from "./utils";

// Shown next to every set of weights.
export const WEIGHTS_NOTE =
  "Weights are AI recommendations, not validated predictions, until calibrated with won/lost data.";

// Mule treats these names as the built-in icp.json: read-only.
export const RESERVED_PROFILE_NAMES = ["default", "likely-mulesoft-buyer"];

// The five criteria the guided editor knows (Mule also allows "funding" and "company_type").
export type CriterionId = "employees" | "industry" | "revenue" | "region" | "tech_stack";
export const CRITERIA: { id: CriterionId; label: string; short: string }[] = [
  { id: "employees", label: "Company size (employees)", short: "Company size" },
  { id: "industry", label: "Industry", short: "Industry" },
  { id: "revenue", label: "Annual revenue (or funding if revenue is missing)", short: "Revenue" },
  { id: "region", label: "Region (HQ country)", short: "Region" },
  { id: "tech_stack", label: "Enterprise SaaS in use (Salesforce etc.)", short: "Tech stack" },
];

export type Weights = Record<CriterionId, number>;
export type Reasons = Record<CriterionId, string>;

// The template's weights (from icp.json).
export const DEFAULT_WEIGHTS: Weights = { employees: 30, industry: 25, revenue: 20, region: 15, tech_stack: 10 };

// Regions are groups of country names that Clay may return as "country".
export type RegionKey = "north_america" | "uk_ireland" | "eu" | "apac" | "latam" | "mea";
export const REGIONS: Record<RegionKey, { label: string; values: string[] }> = {
  north_america: {
    label: "US & Canada",
    values: ["united states", "united states of america", "usa", "us", "u.s.", "canada", "ca"],
  },
  uk_ireland: {
    label: "UK & Ireland",
    values: ["united kingdom", "uk", "gb", "great britain", "england", "scotland", "wales", "northern ireland", "ireland"],
  },
  eu: {
    label: "European Union",
    values: [
      "austria", "belgium", "bulgaria", "croatia", "cyprus", "czechia", "czech republic", "denmark", "estonia",
      "finland", "france", "germany", "greece", "hungary", "italy", "latvia", "lithuania", "luxembourg", "malta",
      "netherlands", "the netherlands", "poland", "portugal", "romania", "slovakia", "slovenia", "spain", "sweden",
    ],
  },
  apac: {
    label: "Asia-Pacific",
    values: ["australia", "new zealand", "japan", "singapore", "india", "south korea", "korea", "hong kong", "china", "taiwan", "indonesia", "malaysia", "philippines", "thailand", "vietnam"],
  },
  latam: { label: "Latin America", values: ["brazil", "mexico", "argentina", "chile", "colombia", "peru"] },
  mea: {
    label: "Middle East & Africa",
    values: ["united arab emirates", "uae", "saudi arabia", "israel", "south africa", "egypt", "nigeria", "kenya", "qatar", "turkey"],
  },
};
export const REGION_KEYS = Object.keys(REGIONS) as RegionKey[];

// Choices for "full points from N employees" and "full points from $N revenue".
export const EMPLOYEE_OPTIONS = [0, 50, 200, 1000, 5000];
export const REVENUE_OPTIONS = [0, 10_000_000, 100_000_000, 1_000_000_000];

// The built-in "Likely MuleSoft buyer" ICP: a copy of aria-mule/src/main/resources/icp.json.
export const DEFAULT_ICP: Icp = {
  name: "Starter template",
  version: "2026-11-13.1",
  data_note:
    "Company data comes from Clay and can be out of date (funding especially). Missing data scores 0 and is listed in missing_data, never guessed.",
  tiers: [
    { tier: "A", min: 80 },
    { tier: "B", min: 60 },
    { tier: "C", min: 40 },
    { tier: "D", min: 0 },
  ],
  criteria: [
    {
      id: "employees", label: "Company size (employees)", field: "size", type: "employee_bands", weight: 30,
      bands: [
        { min: 1000, points: 30, label: "1,000+ employees" },
        { min: 200, points: 15, label: "200-999 employees" },
        { min: 0, points: 0, label: "under 200 employees" },
      ],
    },
    {
      id: "industry", label: "Industry", field: "industry", type: "keyword_groups", weight: 25,
      groups: [
        {
          points: 25, label: "high-fit industry",
          keywords: [
            "financial services", "financial", "banking", "bank", "capital markets", "insurance", "health care",
            "healthcare", "hospital", "medical", "pharmaceutical", "retail", "manufacturing", "telecommunications",
            "telecom", "wireless", "government", "public sector", "public administration", "armed forces", "utilities",
          ],
        },
        { points: 10, label: "technology (partial fit)", keywords: ["technology", "software", "information technology", "it services", "internet"] },
      ],
    },
    {
      id: "revenue", label: "Annual revenue (or funding if revenue is missing)", field: "annual_revenue", type: "money_bands", weight: 20,
      bands: [
        { min: 1000000000, points: 20, label: "$1B+ revenue" },
        { min: 100000000, points: 12, label: "$100M-$1B revenue" },
        { min: 10000000, points: 5, label: "$10M-$100M revenue" },
        { min: 0, points: 0, label: "under $10M revenue" },
      ],
      fallbackField: "total_funding_usd",
      fallbackBands: [
        { min: 500000000, points: 12, label: "$500M+ total funding (revenue missing)" },
        { min: 100000000, points: 8, label: "$100M-$500M total funding (revenue missing)" },
        { min: 20000000, points: 4, label: "$20M-$100M total funding (revenue missing)" },
        { min: 0, points: 0, label: "under $20M total funding (revenue missing)" },
      ],
    },
    {
      id: "region", label: "Region (HQ country)", field: "country", type: "value_list", weight: 15,
      groups: [
        {
          points: 15, label: "US, Canada, UK or EU",
          values: [...REGIONS.north_america.values, ...REGIONS.uk_ireland.values, ...REGIONS.eu.values],
        },
      ],
    },
    {
      id: "tech_stack", label: "Enterprise SaaS in use (Salesforce etc.)", field: "technologies", type: "keyword_groups", weight: 10,
      groups: [
        {
          points: 10, label: "uses enterprise SaaS",
          keywords: ["salesforce", "sap", "oracle", "workday", "servicenow", "netsuite", "microsoft dynamics", "dynamics 365", "hubspot", "zendesk"],
        },
      ],
    },
  ],
};

// Plain-English notes for the template's weights. Shown as "Template note", never as AI reasons.
export const TEMPLATE_NOTES: Reasons = {
  employees: "A generic starting point: larger companies usually have bigger budgets, so size carries the most weight.",
  industry: "A broad starter list of established industries (finance, insurance, healthcare, retail, manufacturing, telecom, public sector); tech gets partial credit. Replace it with your own.",
  revenue: "Revenue is a rough signal of budget. Total funding is used when revenue is missing.",
  region: "Starts with US, Canada, UK and the EU. Change it to where you sell.",
  tech_stack: "Software a company already runs can hint at fit, but Clay rarely has this data, so it weighs least.",
};
export const TEMPLATE_SUMMARY =
  "A generic starter profile: mid-size to large companies in established industries in North America, the UK and the EU. Edit it to match your business.";

// The editable form of an ICP.
export interface Proposal {
  // Where it came from: the AI, template rules, a saved profile, or hand edits.
  source: "ai" | "template" | "profile";
  notice?: string;
  name: string;
  summary: string;
  industriesHigh: string[];
  industriesPartial: string[];
  regions: RegionKey[];
  minEmployees: number;
  minRevenueUsd: number;
  techKeywords: string[];
  weights: Weights;
  reasons: Reasons;
  // Criteria whose weight was moved by hand in Advanced.
  edited?: CriterionId[];
  // Buyer pain points (from the AI draft or a saved 0.7.0 profile).
  painPoints?: string[];
  // How tight the AI drafted it (Broad / Balanced / Strict); undefined = backend default.
  level?: Level;
}

// Business description limits for POST /api/v1/icp/propose (checked in the browser and on the server).
export const DESC_MIN = 20;
export const DESC_MAX = 2000;

export type Level = "broad" | "balanced" | "strict";
export const LEVELS: { id: Level; label: string; hint: string }[] = [
  { id: "broad", label: "Broad", hint: "More companies qualify" },
  { id: "balanced", label: "Balanced", hint: "The middle ground" },
  { id: "strict", label: "Strict", hint: "Only close matches" },
];

// What this app's /api/icp/propose route returns.
export interface ProposeResponse {
  proposal: Proposal;
  ai: {
    used: boolean;
    // "propose" = the real /api/v1/icp/propose; "ask" = older backend, parsed from /api/v1/ask.
    via?: "propose" | "ask";
    model?: string | null;
    correlation_id?: string | null;
    tools_used?: ToolUse[];
    attempts?: number | null;
    level?: string | null;
    usage?: { input_tokens?: number; output_tokens?: number } | null;
  };
}

// Add up the weights.
export function weightTotal(w: Weights): number {
  return CRITERIA.reduce((sum, c) => sum + (w[c.id] || 0), 0);
}

// Scale any weights to whole numbers that add up to exactly 100 (largest-remainder method).
export function normalizeWeights(input: Partial<Record<CriterionId, number>>): Weights {
  const raw = CRITERIA.map((c) => Math.max(0, Number(input[c.id]) || 0));
  const total = raw.reduce((a, b) => a + b, 0);
  if (total <= 0) return { ...DEFAULT_WEIGHTS };
  const exact = raw.map((v) => (v * 100) / total);
  const floors = exact.map((v) => Math.floor(v));
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, r: v - floors[i] })).sort((a, b) => b.r - a.r);
  for (const o of order) {
    if (left <= 0) break;
    floors[o.i] += 1;
    left -= 1;
  }
  const out = {} as Weights;
  CRITERIA.forEach((c, i) => (out[c.id] = floors[i]));
  return out;
}

// Largest option that is <= n (or the smallest option).
export function snapDown(n: number, options: number[]): number {
  let best = options[0];
  for (const o of options) if (n >= o) best = o;
  return best;
}

// Lower-case, trimmed, no blanks, no repeats, each at most 60 characters (Mule's limits).
export function cleanWords(list: string[] | undefined, max = 100): string[] {
  return unique((list ?? []).map((k) => String(k).trim().toLowerCase()).filter((k) => k.length > 0 && k.length <= 60)).slice(0, max);
}

// "2026-11-14.0312" from the current time (UTC). Mule only needs text up to 40 characters.
export function makeVersion(): string {
  const iso = new Date().toISOString();
  return `${iso.slice(0, 10)}.${iso.slice(11, 13)}${iso.slice(14, 16)}`;
}

// Employee bands: full points from T, half points from T/5, nothing below.
function sizeBands(T: number, w: number): Band[] {
  if (T <= 0) return [{ min: 0, points: w, label: "any size" }];
  const mid = Math.floor(T / 5);
  const bands: Band[] = [{ min: T, points: w, label: `${fmtCount(T)}+ employees` }];
  if (mid > 0) bands.push({ min: mid, points: Math.round(w / 2), label: `${fmtCount(mid)}-${fmtCount(T - 1)} employees` });
  bands.push({ min: 0, points: 0, label: `under ${fmtCount(mid > 0 ? mid : T)} employees` });
  return bands;
}

// Revenue bands: full points from T, half points from T/10, nothing below.
function revenueBands(T: number, w: number): Band[] {
  if (T <= 0) return [{ min: 0, points: w, label: "any revenue" }];
  const mid = Math.floor(T / 10);
  return [
    { min: T, points: w, label: `${fmtMoney(T)}+ revenue` },
    { min: mid, points: Math.round(w / 2), label: `${fmtMoney(mid)}-${fmtMoney(T)} revenue` },
    { min: 0, points: 0, label: `under ${fmtMoney(mid)} revenue` },
  ];
}

// Turn the friendly proposal into the ICP JSON Mule validates and stores.
export function proposalToIcp(p: Proposal, version = makeVersion()): Icp {
  const w = p.weights;
  const tpl = (id: string) => DEFAULT_ICP.criteria.find((c) => c.id === id) as Criterion;

  // Industry: a high-fit group (full points) and an optional partial-fit group (40%).
  const high = cleanWords(p.industriesHigh);
  const highList = high.length ? high : (tpl("industry").groups as Group[])[0].keywords ?? [];
  const partial = cleanWords(p.industriesPartial).filter((k) => !highList.includes(k));
  const industryGroups: Group[] = [{ points: w.industry, label: "high-fit industry", keywords: highList }];
  if (partial.length) industryGroups.push({ points: Math.round(w.industry * 0.4), label: "partial-fit industry", keywords: partial });

  // Region: one list of country names from the chosen regions.
  const regionKeys: RegionKey[] = p.regions.length ? p.regions : ["north_america", "uk_ireland", "eu"];
  const regionValues = unique(regionKeys.flatMap((k) => REGIONS[k].values)).slice(0, 100);
  const regionLabel = regionKeys.map((k) => REGIONS[k].label).join(", ").slice(0, 80);

  // Tech stack keywords.
  const tech = cleanWords(p.techKeywords);
  const techList = tech.length ? tech : (tpl("tech_stack").groups as Group[])[0].keywords ?? [];

  // Funding fallback for revenue: the template's bands, scaled to this weight.
  const fallback = (tpl("revenue").fallbackBands as Band[]).map((b) => ({
    min: b.min,
    points: Math.min(w.revenue, Math.round((b.points * w.revenue) / 20)),
    label: b.label,
  }));

  const icp: Icp = {
    name: (p.name.trim() || "Custom ICP").slice(0, 60),
    version,
    data_note: DEFAULT_ICP.data_note,
    tiers: DEFAULT_ICP.tiers,
    criteria: [
      { id: "employees", label: "Company size (employees)", field: "size", type: "employee_bands", weight: w.employees, bands: sizeBands(p.minEmployees, w.employees) },
      { id: "industry", label: "Industry", field: "industry", type: "keyword_groups", weight: w.industry, groups: industryGroups },
      {
        id: "revenue", label: "Annual revenue (or funding if revenue is missing)", field: "annual_revenue", type: "money_bands", weight: w.revenue,
        bands: revenueBands(p.minRevenueUsd, w.revenue), fallbackField: "total_funding_usd", fallbackBands: fallback,
      },
      { id: "region", label: "Region (HQ country)", field: "country", type: "value_list", weight: w.region, groups: [{ points: w.region, label: regionLabel, values: regionValues }] },
      { id: "tech_stack", label: "Enterprise SaaS in use (Salesforce etc.)", field: "technologies", type: "keyword_groups", weight: w.tech_stack, groups: [{ points: w.tech_stack, label: "uses enterprise SaaS", keywords: techList }] },
    ],
  };
  // Backend 0.7.0 stores a reason per criterion and the pain points, so send them along.
  icp.criteria = icp.criteria.map((c) => {
    const r = p.reasons[c.id as CriterionId]?.trim();
    return r ? { ...c, reason: r.slice(0, 400) } : c;
  });
  const pains = (p.painPoints ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 10);
  if (pains.length) icp.pain_points = pains;
  return icp;
}

// Turn a saved ICP back into the friendly form (best effort; unknown criteria are flagged).
export function icpToProposal(icp: Icp, source: Proposal["source"], reasons?: Reasons): Proposal {
  const by = (id: string) => icp.criteria.find((c) => c.id === id);
  const weights = {} as Weights;
  CRITERIA.forEach((c) => (weights[c.id] = by(c.id)?.weight ?? 0));
  const industryGroups = [...(by("industry")?.groups ?? [])].sort((a, b) => b.points - a.points);
  const regionVals = new Set((by("region")?.groups ?? []).flatMap((g) => (g.values ?? []).map((v) => v.toLowerCase())));
  const regions = REGION_KEYS.filter((k) => {
    const vals = REGIONS[k].values;
    return vals.filter((v) => regionVals.has(v)).length >= Math.ceil(vals.length / 2);
  });
  const topMin = (c?: Criterion) => {
    const bands = [...(c?.bands ?? [])].sort((a, b) => b.points - a.points || b.min - a.min);
    return bands[0]?.min ?? 0;
  };
  const unsupported = icp.criteria.filter((c) => !CRITERIA.some((k) => k.id === c.id)).map((c) => c.id);
  const total = weightTotal(weights);
  const finalWeights = total === 100 ? weights : normalizeWeights(weights);
  const savedReasons = {} as Reasons;
  CRITERIA.forEach((c) => {
    const stored = by(c.id)?.reason;
    savedReasons[c.id] = typeof stored === "string" && stored.trim() ? stored.trim() : `Weight ${weights[c.id]} as stored in this profile (no reason was saved with it).`;
  });
  return {
    source,
    notice: unsupported.length
      ? `This profile also uses ${unsupported.join(", ")}, which the guided editor doesn't edit. Saving from here keeps only the five standard criteria${total !== 100 ? ", so the weights were rescaled to 100" : ""}.`
      : undefined,
    name: icp.name,
    summary: typeof icp.description === "string" ? icp.description.slice(0, 300) : "",
    industriesHigh: industryGroups[0]?.keywords ?? [],
    industriesPartial: industryGroups[1]?.keywords ?? [],
    regions,
    minEmployees: snapDown(topMin(by("employees")), EMPLOYEE_OPTIONS),
    minRevenueUsd: snapDown(topMin(by("revenue")), REVENUE_OPTIONS),
    techKeywords: by("tech_stack")?.groups?.[0]?.keywords ?? [],
    weights: finalWeights,
    reasons: reasons ?? savedReasons,
    painPoints: Array.isArray(icp.pain_points) ? icp.pain_points.filter((x) => typeof x === "string").slice(0, 10) : undefined,
  };
}

// The "Likely MuleSoft buyer" starting template as a proposal.
export function templateProposal(): Proposal {
  return { ...icpToProposal(DEFAULT_ICP, "template", TEMPLATE_NOTES), summary: TEMPLATE_SUMMARY };
}

// "Healthcare buyers (US)" -> "healthcare-buyers-us". Never returns a reserved name.
export function slugify(name: string): string {
  let s = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  if (s.length < 2) s = "my-icp";
  if (RESERVED_PROFILE_NAMES.includes(s)) s = `${s}-copy`.slice(0, 40);
  return s;
}

// Mule's rule (icp-profile-name.dwl): 2-40 lower-case letters, digits or hyphens, starting with a letter or digit.
export const PROFILE_NAME_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
export function validProfileName(n: string): boolean {
  return PROFILE_NAME_RE.test(n) && !RESERVED_PROFILE_NAMES.includes(n);
}
