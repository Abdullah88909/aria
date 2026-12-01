// The ICP (ideal customer profile) helpers shared by the Setup screen and the server routes.
// A "Proposal" is the friendly, editable form of an ICP. proposalToIcp() turns it into
// the exact JSON layout Mule's icp-validate.dwl accepts (same as icp.json).
import type { Band, Criterion, Group, Icp, ToolUse } from "./types";
import { fmtCount, fmtMoney, unique } from "./utils";

// Shown next to every set of weights.
export const WEIGHTS_NOTE =
  "Weights are AI recommendations, not validated predictions, until calibrated with won/lost data.";

// Shown when a criterion's weight is 0 (Mule 0.7.6 uses this wording in the score breakdown too).
export const NOT_WEIGHTED_LABEL = "Not weighted";

// No names are reserved (AC-026): "default" and "likely-mulesoft-buyer" are ordinary profile names.
export const RESERVED_PROFILE_NAMES: string[] = [];

// The seven criteria Mule's icp-validate.dwl knows how to score (max 7).
export type CriterionId = "employees" | "industry" | "revenue" | "funding" | "region" | "tech_stack" | "company_type";
export const CRITERIA: { id: CriterionId; label: string; short: string }[] = [
  { id: "employees", label: "Company size (employees)", short: "Company size" },
  { id: "industry", label: "Industry", short: "Industry" },
  { id: "revenue", label: "Annual revenue", short: "Revenue" },
  { id: "funding", label: "Total funding", short: "Funding" },
  { id: "region", label: "Region (HQ country)", short: "Region" },
  { id: "tech_stack", label: "Enterprise SaaS in use (Salesforce etc.)", short: "Tech stack" },
  { id: "company_type", label: "Company type (public, private, etc.)", short: "Company type" },
];

export type Weights = Record<CriterionId, number>;
export type Reasons = Record<CriterionId, string>;

// Default shares. They add up to 100. company_type starts at 0 (visible as "Not weighted") until types are set.
export const DEFAULT_WEIGHTS: Weights = {
  employees: 25, industry: 20, revenue: 15, funding: 15, region: 15, tech_stack: 10, company_type: 0,
};

// Regions are groups of country names that Clay may return as "country".
// Keys must match what Mule 0.7.6 discover-clay-query.dwl can expand (no "emea" key).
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

// Map a UI label, alias, or key to the exact keys Mule can expand. "emea" is not a Mule key.
export function parseRegionKeys(input: unknown): RegionKey[] {
  const raw = Array.isArray(input) ? input : [];
  const out: RegionKey[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const t = item.trim().toLowerCase();
    const snake = t.replace(/[\s-]+/g, "_");
    if ((REGION_KEYS as string[]).includes(t)) { out.push(t as RegionKey); continue; }
    if ((REGION_KEYS as string[]).includes(snake)) { out.push(snake as RegionKey); continue; }
    if (snake === "emea" || t === "emea") { out.push("uk_ireland", "eu", "mea"); continue; }
    const byLabel = REGION_KEYS.find((k) => REGIONS[k].label.toLowerCase() === t);
    if (byLabel) out.push(byLabel);
  }
  return unique(out);
}

// Canonical ladder cuts (low to high). Slightly finer than the UI options so a
// low or mid target still gets 3-4 rungs (adjacent + far), not just "under / over".
export const EMPLOYEE_CUTS = [0, 50, 200, 1000, 5000];
export const REVENUE_CUTS = [0, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000];
export const FUNDING_CUTS = [0, 5_000_000, 20_000_000, 100_000_000, 500_000_000];
export const EMPLOYEE_OPTIONS = [0, 50, 200, 1000, 5000];
export const REVENUE_OPTIONS = [0, 10_000_000, 100_000_000, 1_000_000_000];
export const FUNDING_OPTIONS = [0, 20_000_000, 100_000_000, 500_000_000];

// Common Clay "type" values, used when company_type is present but unweighted (groups cannot be empty).
export const COMPANY_TYPE_VALUES = [
  "public company", "privately held", "partnership", "nonprofit", "government agency",
  "educational", "educational institution", "self-employed", "self-owned",
];

// The built-in starter ICP. Weights match DEFAULT_WEIGHTS. Funding is its own criterion (no revenue fallback).
export const DEFAULT_ICP: Icp = {
  name: "Starter template",
  version: "2026-11-14.1",
  data_note:
    "Company data comes from Clay and can be out of date (funding especially). Missing data scores 0 and is listed in missing_data, never guessed.",
  tiers: [
    { tier: "A", min: 80 },
    { tier: "B", min: 60 },
    { tier: "C", min: 40 },
    { tier: "D", min: 0 },
  ],
  criteria: [], // filled below once gradedBands is defined
};

// Plain-English notes for the template's weights. Shown as "Template note", never as AI reasons.
export const TEMPLATE_NOTES: Reasons = {
  employees: "A generic starting point: larger companies usually have bigger budgets, so size carries the most weight.",
  industry: "A broad starter list of established industries (finance, insurance, healthcare, retail, manufacturing, telecom, public sector); tech gets partial credit. Replace it with your own.",
  revenue: "Revenue is a rough signal of budget. It is scored on its own; funding has its own criterion.",
  funding: "Total funding is its own signal, useful when a company is still private or revenue is missing. It is not used as a stand-in for revenue.",
  region: "Starts with US, Canada, UK and the EU. Change it to where you sell.",
  tech_stack: "Software a company already runs can hint at fit, but Clay rarely has this data, so it weighs least.",
  company_type: "Not weighted until you pick types such as public or privately held. Left visible so it is not dropped on save.",
};
export const TEMPLATE_SUMMARY =
  "A generic starter profile: mid-size to large companies in established industries in North America, the UK and the EU. Edit it to match your business.";

// The editable form of an ICP.
export interface Proposal {
  reviewedIcp?: Icp;
  // Where it came from: the AI, template rules, a saved profile, or hand edits.
  source: "ai" | "template" | "profile";
  notice?: string;
  name: string;
  summary: string;
  industriesHigh: string[];
  industriesPartial: string[];
  regions: RegionKey[];
  // Target size range. maxEmployees is the exclusive top of the full-points band (null = open-ended, e.g. 1,000+).
  minEmployees: number;
  maxEmployees?: number | null;
  minRevenueUsd: number;
  maxRevenueUsd?: number | null;
  minFundingUsd: number;
  maxFundingUsd?: number | null;
  techKeywords: string[];
  companyTypes: string[];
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
export function weightTotal(w: Partial<Weights> | Weights): number {
  return CRITERIA.reduce((sum, c) => sum + (Number(w[c.id]) || 0), 0);
}

// Scale any weights to whole numbers that add up to exactly 100 (largest-remainder method).
// Zero weights stay 0 (those criteria stay visible as "Not weighted").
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

// If a draft leaves out a criterion that still has a target, give it the default share instead of silently using 0.
// Criteria with no target stay at 0 and remain visible as "Not weighted". Then non-zero weights are rescaled to 100.
export function fillOmittedWeights(
  input: Partial<Record<CriterionId, number>>,
  hasTarget: Partial<Record<CriterionId, boolean>>,
): Weights {
  const raw = {} as Partial<Weights>;
  for (const c of CRITERIA) {
    const given = input[c.id];
    if (typeof given === "number" && Number.isFinite(given)) raw[c.id] = Math.max(0, given);
    else if (hasTarget[c.id]) raw[c.id] = DEFAULT_WEIGHTS[c.id];
    else raw[c.id] = 0;
  }
  const total = weightTotal(raw);
  if (total === 100) return raw as Weights;
  return normalizeWeights(raw);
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

// Swap inverted bounds (min > max) instead of collapsing them to "any size" / "any revenue".
export function orderedRange(min: number, max?: number | null): { min: number; max: number | null } {
  const lo = Math.max(0, Number.isFinite(Number(min)) ? Number(min) : 0);
  const hi = max == null || max === 0 || !Number.isFinite(Number(max)) ? null : Number(max);
  if (hi == null) return { min: lo, max: null };
  if (lo > hi) return { min: hi, max: lo };
  return { min: lo, max: hi };
}

function uniqueSorted(nums: number[]): number[] {
  return Array.from(new Set(nums.filter((n) => Number.isFinite(n) && n >= 0))).sort((a, b) => a - b);
}

function pointsForDistance(distance: number, w: number): number {
  if (distance <= 0) return w;
  if (distance === 1) return Math.round(w * 0.5);
  if (distance === 2) return Math.round(w * 0.2);
  return 0;
}

type Unit = "employees" | "revenue" | "funding";

function bandLabel(unit: Unit, min: number, max: number | null, any: boolean): string {
  if (unit === "employees") {
    if (any && min === 0 && max == null) return "any size (partial credit; no target was set)";
    if (min === 0 && max != null) return `under ${fmtCount(max)} employees`;
    if (max == null) return `${fmtCount(min)}+ employees`;
    return `${fmtCount(min)}-${fmtCount(max - 1)} employees`;
  }
  const noun = unit === "funding" ? "total funding" : "revenue";
  if (any && min === 0 && max == null) return `any ${noun} (partial credit; no target was set)`;
  if (min === 0 && max != null) return `under ${fmtMoney(max)} ${noun}`;
  if (max == null) return `${fmtMoney(min)}+ ${noun}`;
  return `${fmtMoney(min)}-${fmtMoney(max)} ${noun}`;
}

// 3-4 graded bands, low to high, strictly increasing mins, no overlaps.
// Target range gets full points, adjacent ~50%, one step out ~20%, far bands 0.
// A catch-all "any" (min 0, no max) band never gets full points — it is capped at half weight.
export function gradedBands(opts: { cuts: number[]; targetMin: number; targetMax?: number | null; weight: number; unit: Unit }): Band[] {
  const w = Math.max(0, Math.round(opts.weight));
  const { min: tMin, max: tMax } = orderedRange(opts.targetMin, opts.targetMax);
  const any = tMin === 0 && tMax == null;
  const cuts = uniqueSorted([0, ...opts.cuts, tMin, ...(tMax != null ? [tMax] : [])]);
  const intervals: { min: number; max: number | null }[] = [];
  for (let i = 0; i < cuts.length; i++) intervals.push({ min: cuts[i], max: i + 1 < cuts.length ? cuts[i + 1] : null });

  const inTarget = (iv: { min: number; max: number | null }) => {
    if (any) return false;
    const ivEnd = iv.max ?? Infinity;
    const tEnd = tMax ?? Infinity;
    return iv.min < tEnd && ivEnd > tMin;
  };
  const targetIdx = intervals.map((iv, i) => (inTarget(iv) ? i : -1)).filter((i) => i >= 0);
  const dist = (i: number) => {
    if (any || !targetIdx.length) return 99;
    return Math.min(...targetIdx.map((t) => Math.abs(t - i)));
  };

  const relabel = (bands: Band[]): Band[] =>
    bands.map((b, i) => {
      const next = bands[i + 1];
      return { ...b, label: bandLabel(opts.unit, b.min, next ? next.min : null, any && bands.length === 1) };
    });

  let bands: Band[] = intervals.map((iv, i) => {
    let pts = any ? Math.round(w * 0.5) : pointsForDistance(dist(i), w);
    // Never give a min-0 catch-all (or a non-target min-0 band) the full weight.
    if (iv.min === 0 && (any || !inTarget(iv)) && w > 0 && pts >= w) pts = Math.round(w * 0.5);
    return { min: iv.min, points: pts, label: bandLabel(opts.unit, iv.min, iv.max, false) };
  });

  // Merge adjacent bands that have the same points, then cap at 4 rungs by
  // folding the farthest leftover into its neighbour (keeping the neighbour's points).
  const merged: Band[] = [];
  for (const b of bands) {
    const prev = merged[merged.length - 1];
    if (prev && prev.points === b.points) continue;
    merged.push({ ...b });
  }
  while (merged.length > 4) {
    // Prefer merging at the end that is farther from the target (lower points).
    const leftDiff = Math.abs((merged[0].points ?? 0) - (merged[1].points ?? 0));
    const rightDiff = Math.abs((merged[merged.length - 1].points ?? 0) - (merged[merged.length - 2].points ?? 0));
    if (leftDiff <= rightDiff) merged.splice(0, 2, { min: merged[0].min, points: merged[1].points });
    else {
      const a = merged[merged.length - 2];
      merged.splice(merged.length - 2, 2, { min: a.min, points: a.points });
    }
  }
  return relabel(merged);
}

export function sizeBands(min: number, w: number, max?: number | null): Band[] {
  return gradedBands({ cuts: EMPLOYEE_CUTS, targetMin: min, targetMax: max, weight: w, unit: "employees" });
}
export function revenueBands(min: number, w: number, max?: number | null): Band[] {
  return gradedBands({ cuts: REVENUE_CUTS, targetMin: min, targetMax: max, weight: w, unit: "revenue" });
}
export function fundingBands(min: number, w: number, max?: number | null): Band[] {
  return gradedBands({ cuts: FUNDING_CUTS, targetMin: min, targetMax: max, weight: w, unit: "funding" });
}

// Plain-English target for the setup preview.
export function describeTarget(unit: Unit, min: number, max?: number | null): string {
  const { min: a, max: b } = orderedRange(min, max);
  if (a === 0 && b == null) {
    if (unit === "employees") return "Any size (partial credit; no target was set)";
    return unit === "funding" ? "Any funding (partial credit; no target was set)" : "Any revenue (partial credit; no target was set)";
  }
  const mid = bandLabel(unit, a, b, false);
  return `Full points for ${mid}`;
}

// Fill DEFAULT_ICP.criteria now that the ladder helpers exist.
DEFAULT_ICP.criteria = [
  {
    id: "employees", label: "Company size (employees)", field: "size", type: "employee_bands", weight: 25,
    bands: sizeBands(1000, 25),
    reason: TEMPLATE_NOTES.employees,
  },
  {
    id: "industry", label: "Industry", field: "industry", type: "keyword_groups", weight: 20,
    groups: [
      {
        points: 20, label: "high-fit industry",
        keywords: [
          "financial services", "financial", "banking", "bank", "capital markets", "insurance", "health care",
          "healthcare", "hospital", "medical", "pharmaceutical", "retail", "manufacturing", "telecommunications",
          "telecom", "wireless", "government", "public sector", "public administration", "armed forces", "utilities",
        ],
      },
      { points: 8, label: "technology (partial fit)", keywords: ["technology", "software", "information technology", "it services", "internet"] },
    ],
    reason: TEMPLATE_NOTES.industry,
  },
  {
    id: "revenue", label: "Annual revenue", field: "annual_revenue", type: "money_bands", weight: 15,
    bands: revenueBands(1_000_000_000, 15),
    reason: TEMPLATE_NOTES.revenue,
  },
  {
    id: "funding", label: "Total funding", field: "total_funding_usd", type: "money_bands", weight: 15,
    bands: fundingBands(100_000_000, 15),
    reason: TEMPLATE_NOTES.funding,
  },
  {
    id: "region", label: "Region (HQ country)", field: "country", type: "value_list", weight: 15,
    groups: [
      {
        points: 15, label: "US, Canada, UK or EU",
        values: [...REGIONS.north_america.values, ...REGIONS.uk_ireland.values, ...REGIONS.eu.values],
      },
    ],
    reason: TEMPLATE_NOTES.region,
  },
  {
    id: "tech_stack", label: "Enterprise SaaS in use (Salesforce etc.)", field: "technologies", type: "keyword_groups", weight: 10,
    groups: [
      {
        points: 10, label: "uses enterprise SaaS",
        keywords: ["salesforce", "sap", "oracle", "workday", "servicenow", "netsuite", "microsoft dynamics", "dynamics 365", "hubspot", "zendesk"],
      },
    ],
    reason: TEMPLATE_NOTES.tech_stack,
  },
  {
    id: "company_type", label: "Company type (public, private, etc.)", field: "type", type: "value_list", weight: 0,
    groups: [{ points: 0, label: "Not weighted", values: COMPANY_TYPE_VALUES }],
    reason: TEMPLATE_NOTES.company_type,
  },
];

function hasTargetFromProposal(p: Proposal): Partial<Record<CriterionId, boolean>> {
  return {
    employees: true,
    industry: !!(p.industriesHigh?.length || p.industriesPartial?.length),
    revenue: true,
    funding: true,
    region: true,
    tech_stack: !!(p.techKeywords && p.techKeywords.length),
    company_type: !!(p.companyTypes && p.companyTypes.length),
  };
}

// Turn the friendly proposal into the ICP JSON Mule validates and stores.
export function proposalToIcp(p: Proposal, version = makeVersion()): Icp {
  if (p.reviewedIcp?.intent) return { ...p.reviewedIcp, name: p.name.trim(), version };
  const w = fillOmittedWeights(p.weights, hasTargetFromProposal(p));
  const tpl = (id: string) => DEFAULT_ICP.criteria.find((c) => c.id === id) as Criterion;

  const high = cleanWords(p.industriesHigh);
  const highList = high.length ? high : (tpl("industry").groups as Group[])[0].keywords ?? [];
  const partial = cleanWords(p.industriesPartial).filter((k) => !highList.includes(k));
  const industryGroups: Group[] = [{ points: w.industry, label: "high-fit industry", keywords: highList }];
  if (partial.length) industryGroups.push({ points: Math.round(w.industry * 0.4), label: "partial-fit industry", keywords: partial });

  const regionKeys: RegionKey[] = p.regions.length ? parseRegionKeys(p.regions) : ["north_america", "uk_ireland", "eu"];
  const regionValues = unique(regionKeys.flatMap((k) => REGIONS[k].values)).slice(0, 100);
  const regionLabel = regionKeys.map((k) => REGIONS[k].label).join(", ").slice(0, 80);

  const tech = cleanWords(p.techKeywords);
  const techList = tech.length ? tech : (w.tech_stack > 0 ? ((tpl("tech_stack").groups as Group[])[0].keywords ?? []) : ["salesforce"]);
  const types = cleanWords(p.companyTypes);
  const typeList = types.length ? types : COMPANY_TYPE_VALUES;

  const size = orderedRange(p.minEmployees, p.maxEmployees);
  const revRaw = orderedRange(p.minRevenueUsd, p.maxRevenueUsd);
  // Keep revenue consistent with size: a profile for small companies (a size ceiling) with "revenue $1M and up" would give
  // a $10B giant full revenue points. So when size has a ceiling and revenue has none, cap revenue at what that many people
  // could plausibly bring in (a generous $500k per employee, rounded up to the next ladder step).
  const impliedRevMax = size.max != null && revRaw.max == null ? (REVENUE_CUTS.find((c) => c >= size.max! * 500_000 && c > revRaw.min) ?? null) : null;
  const rev = { min: revRaw.min, max: revRaw.max ?? impliedRevMax };
  const fund = orderedRange(p.minFundingUsd ?? 0, p.maxFundingUsd);

  const criteria: Criterion[] = [
    { id: "employees", label: "Company size (employees)", field: "size", type: "employee_bands", weight: w.employees, bands: sizeBands(size.min, w.employees, size.max) },
    { id: "industry", label: "Industry", field: "industry", type: "keyword_groups", weight: w.industry, groups: industryGroups },
    { id: "revenue", label: "Annual revenue", field: "annual_revenue", type: "money_bands", weight: w.revenue, bands: revenueBands(rev.min, w.revenue, rev.max) },
    // Funding is its own criterion. Revenue no longer falls back to total_funding_usd, so funding is not counted twice.
    { id: "funding", label: "Total funding", field: "total_funding_usd", type: "money_bands", weight: w.funding, bands: fundingBands(fund.min, w.funding, fund.max) },
    { id: "region", label: "Region (HQ country)", field: "country", type: "value_list", weight: w.region, groups: [{ points: w.region, label: regionLabel, values: regionValues }] },
    { id: "tech_stack", label: "Enterprise SaaS in use (Salesforce etc.)", field: "technologies", type: "keyword_groups", weight: w.tech_stack, groups: [{ points: w.tech_stack, label: "uses enterprise SaaS", keywords: techList }] },
    { id: "company_type", label: "Company type (public, private, etc.)", field: "type", type: "value_list", weight: w.company_type, groups: [{ points: w.company_type, label: types.length ? "listed company type" : "Not weighted", values: typeList }] },
  ];

  const icp: Icp = {
    name: (p.name.trim() || "Custom ICP").slice(0, 60),
    version,
    data_note: DEFAULT_ICP.data_note,
    tiers: DEFAULT_ICP.tiers,
    criteria,
  };
  // Mule allows an optional reason per criterion, max 300 characters.
  icp.criteria = icp.criteria.map((c) => {
    const r = p.reasons[c.id as CriterionId]?.trim();
    return r ? { ...c, reason: r.slice(0, 300) } : c;
  });
  const pains = (p.painPoints ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 10);
  if (pains.length) icp.pain_points = pains;
  return icp;
}

// Read the full-points band(s) of a ladder back into a min/max range. Swaps inverted bounds.
export function rangeFromBands(c?: Criterion, cuts: number[] = EMPLOYEE_CUTS): { min: number; max: number | null } {
  const bands = [...(c?.bands ?? [])].filter((b) => typeof b.min === "number");
  if (!bands.length) return { min: 0, max: null };
  const topPts = Math.max(...bands.map((b) => b.points));
  // If every band has the same points, this was an "any" ladder (or unweighted).
  if (bands.every((b) => b.points === topPts)) return { min: 0, max: null };
  const targets = bands.filter((b) => b.points === topPts).sort((a, b) => a.min - b.min);
  const min = targets[0].min;
  const higher = bands.filter((b) => b.min > targets[targets.length - 1].min && b.points < topPts).sort((a, b) => a.min - b.min);
  const max = higher[0]?.min ?? null;
  const range = orderedRange(min, max);
  return { min: snapDown(range.min, cuts), max: range.max };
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
  const emp = rangeFromBands(by("employees"), EMPLOYEE_CUTS);
  const rev = rangeFromBands(by("revenue"), REVENUE_CUTS);
  const fund = rangeFromBands(by("funding"), FUNDING_CUTS);
  const unsupported = icp.criteria.filter((c) => !CRITERIA.some((k) => k.id === c.id)).map((c) => c.id);
  const total = weightTotal(weights);
  const finalWeights = total === 100 ? weights : normalizeWeights(weights);
  const savedReasons = {} as Reasons;
  CRITERIA.forEach((c) => {
    const stored = by(c.id)?.reason;
    if (typeof stored === "string" && stored.trim()) savedReasons[c.id] = stored.trim();
    else if ((weights[c.id] ?? 0) === 0) savedReasons[c.id] = "Not weighted in this profile.";
    else savedReasons[c.id] = `Weight ${weights[c.id]} as stored in this profile (no reason was saved with it).`;
  });
  const typeGroup = [...(by("company_type")?.groups ?? [])].sort((a, b) => b.points - a.points)[0];
  const typeValues = (typeGroup?.values ?? []).map((v) => v.toLowerCase());
  // Don't treat the placeholder list as a user-chosen target when the criterion is unweighted.
  const cleanedTypes = (weights.company_type ?? 0) > 0 ? typeValues : [];
  return {
    source,
    reviewedIcp: icp.intent ? icp : undefined,
    notice: !icp.intent && unsupported.length
      ? `This profile also uses ${unsupported.join(", ")}, which the guided editor doesn't edit. Saving from here keeps the seven standard criteria${total !== 100 ? ", so the weights were rescaled to 100" : ""}.`
      : undefined,
    name: icp.name,
    summary: typeof icp.description === "string" ? icp.description.slice(0, 300) : "",
    industriesHigh: industryGroups[0]?.keywords ?? [],
    industriesPartial: industryGroups[1]?.keywords ?? [],
    regions,
    minEmployees: emp.min,
    maxEmployees: emp.max,
    minRevenueUsd: rev.min,
    maxRevenueUsd: rev.max,
    minFundingUsd: fund.min,
    maxFundingUsd: fund.max,
    techKeywords: by("tech_stack")?.groups?.[0]?.keywords ?? [],
    companyTypes: cleanedTypes,
    weights: finalWeights,
    reasons: reasons ?? savedReasons,
    painPoints: Array.isArray(icp.pain_points) ? icp.pain_points.filter((x) => typeof x === "string").slice(0, 10) : undefined,
  };
}

// The starter template as a proposal.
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
