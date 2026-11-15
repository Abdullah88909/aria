// Local copy of Mule's icp-score.dwl rules (0.7.6), for sample mode and unit checks.
// Same input always gives the same score. No live backend calls. Do not invent missing values.
import type { Band, BreakdownRow, Criterion, Group, Icp, ScoreResult } from "./types";

export const NOT_WEIGHTED_REASON = "Not weighted in this profile (0 points possible).";

export type CompanyProfile = {
  size?: unknown;
  industry?: unknown;
  annual_revenue?: unknown;
  total_funding_usd?: unknown;
  country?: unknown;
  technologies?: unknown;
  type?: unknown;
  [key: string]: unknown;
};

function present(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === "string" && v.trim() === "") return false;
  if (Array.isArray(v) && v.length === 0) return false;
  return true;
}

function asText(v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => String(x ?? "")).join(", ").toLowerCase();
  if (v == null) return "";
  return String(v).toLowerCase();
}

function times(letter: string): number {
  if (letter === "K") return 1_000;
  if (letter === "M") return 1_000_000;
  if (letter === "B") return 1_000_000_000;
  if (letter === "T") return 1_000_000_000_000;
  return 1;
}

// Money: a number stays; text like "1B-10B", "$1B+", "10M-50M" uses the lower end; "<1M" is just under.
export function money(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return null;
  const t = v.toUpperCase().replace(/USD/g, "").replace(/[$,\s]/g, "");
  const g = t.match(/^(<)?([0-9]+(?:\.[0-9]+)?)([KMBT]?).*$/);
  if (!g) return null;
  return Number(g[2]) * times(g[3] ?? "") - (g[1] === "<" ? 1 : 0);
}

// Employee count: a number stays; "5,001-10,000 employees" or "10,001+" uses the lower end.
export function employees(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return null;
  const g = v.replace(/,/g, "").match(/^\s*([0-9]+).*$/);
  return g ? Number(g[1]) : null;
}

function bandFor(n: number, bands: Band[] | undefined): Band | null {
  const ok = (bands ?? []).filter((b) => b && typeof b.min === "number" && n >= b.min);
  if (!ok.length) return null;
  return ok.sort((a, b) => b.min - a.min)[0];
}

function pts(b: { points?: number } | null, weight: number): number {
  if (!b) return 0;
  return Math.max(0, Math.min(Number(b.points ?? 0), weight));
}

type Row = BreakdownRow & { missing: boolean };

function scoreOne(c: Criterion, profile: CompanyProfile): Row {
  const weight = typeof c.weight === "number" ? c.weight : 0;
  const raw = profile[c.field];
  const fallbackRaw = typeof c.fallbackField === "string" ? profile[c.fallbackField] : undefined;
  const base = { criterion: c.id ?? "unknown", label: c.label ?? c.id, max: weight };
  // 0.7.6: weight 0 is "Not weighted", never missing data.
  if (weight <= 0) return { ...base, value: raw ?? null, points: 0, reason: NOT_WEIGHTED_REASON, missing: false };

  if (c.type === "money_bands" && !present(raw) && present(fallbackRaw) && money(fallbackRaw) != null) {
    const b = bandFor(money(fallbackRaw) as number, c.fallbackBands);
    return { ...base, value: fallbackRaw, points: pts(b, weight), reason: `${b?.label ?? "no band matched"} (from ${c.fallbackField})`, missing: false };
  }
  if (!present(raw)) return { ...base, value: null, points: 0, reason: `No data from Clay for ${c.field ?? "?"}.`, missing: true };

  if (c.type === "employee_bands") {
    const n = employees(raw);
    if (n == null) return { ...base, value: raw, points: 0, reason: "Could not read an employee count from this value.", missing: true };
    const b = bandFor(n, c.bands);
    return { ...base, value: raw, points: pts(b, weight), reason: `${b?.label ?? "no band matched"} (counted from ${n})`, missing: false };
  }
  if (c.type === "money_bands") {
    const n = money(raw);
    if (n == null) return { ...base, value: raw, points: 0, reason: "Could not read an amount from this value.", missing: true };
    const b = bandFor(n, c.bands);
    return { ...base, value: raw, points: pts(b, weight), reason: b?.label ?? "no band matched", missing: false };
  }
  if (c.type === "keyword_groups") {
    const t = asText(raw);
    const g = ((c.groups ?? []) as Group[]).find((x) => (x.keywords ?? []).some((k) => typeof k === "string" && t.includes(k.toLowerCase())));
    if (!g) return { ...base, value: raw, points: 0, reason: "No ICP keyword matched.", missing: false };
    return { ...base, value: raw, points: pts(g, weight), reason: g.label ?? "matched", missing: false };
  }
  if (c.type === "value_list") {
    const t = asText(raw).trim();
    const g = ((c.groups ?? []) as Group[]).find((x) => (x.values ?? []).map((k) => String(k ?? "").toLowerCase()).includes(t));
    if (!g) return { ...base, value: raw, points: 0, reason: "Not in the ICP list.", missing: false };
    return { ...base, value: raw, points: pts(g, weight), reason: g.label ?? "matched", missing: false };
  }
  return { ...base, value: raw, points: 0, reason: "Unknown criterion type in icp.json.", missing: false };
}

// Score one company against an ICP with the same rules Mule uses.
export function scoreIcp(icp: Icp, profile: CompanyProfile, extras?: { domain?: string; company?: string | null }): Omit<ScoreResult, "cached" | "error" | "match_warning" | "icp_profile"> & { data_coverage: number } {
  const criteria = (icp.criteria ?? []).filter((c) => c && typeof c === "object");
  const rows = criteria.map((c) => scoreOne(c, profile));
  const totalWeight = criteria.reduce((s, c) => s + (typeof c.weight === "number" ? c.weight : 0), 0);
  const earned = rows.reduce((s, r) => s + r.points, 0);
  const knownWeight = criteria.reduce((s, c, i) => s + (typeof c.weight === "number" && !rows[i].missing ? c.weight : 0), 0);
  const score = totalWeight > 0 ? Math.round((earned * 100) / totalWeight) : 0;
  const tiers = [...(icp.tiers ?? [{ tier: "A", min: 80 }, { tier: "B", min: 60 }, { tier: "C", min: 40 }, { tier: "D", min: 0 }])].sort((a, b) => (b.min ?? 0) - (a.min ?? 0));
  return {
    domain: extras?.domain ?? "",
    company: extras?.company ?? null,
    score,
    tier: tiers.find((t) => score >= (t.min ?? 0))?.tier ?? "D",
    breakdown: rows.map(({ missing: _m, ...r }) => r),
    data_coverage: totalWeight > 0 ? Math.round((knownWeight * 100) / totalWeight) : 0,
    missing_data: rows.filter((r) => r.missing).map((r) => r.criterion),
    icp_version: icp.version ?? null,
    icp_name: icp.name ?? null,
  };
}
