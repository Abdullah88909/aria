// POST /api/companies/discover {profileId, limit, filters} -> aria-mule POST /api/v1/companies/discover.
// Pass the backend assessment and discovery diagnostics through together.
// Honesty rule: this route NEVER invents companies or scores, not even in sample mode.
import { ariaRequest, isSampleRequest, json, respond, sampleJson } from "@/lib/server/aria";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import { PROFILE_NAME_RE } from "@/lib/icp";
import type { DiscoverFilters, DiscoverItem, DiscoverMeta, DiscoverResponse, Signal } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Full discovery can take ~2 minutes; allow up to 300 s (the Mule fetch times out at 295 s).
export const maxDuration = 300;

const COMING_SOON = "Sample mode does not run company discovery. Use a connected workspace to search providers.";

function comingSoon(upstreamStatus: number | null, profile: string): DiscoverResponse {
  return { available: false, results: [], profile, message: COMING_SOON, upstream_status: upstreamStatus };
}

const strings = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80).slice(0, max) : undefined;

// Keep sourced observations readable even if an older provider omits optional fields.
function observation(raw: unknown): Signal | null {
  const s = asObject(raw);
  if (!s || typeof s.signal !== "string" || typeof s.evidence !== "string") return null;
  if (s.status !== "detected" && s.status !== "not_detected" && s.status !== "not_available") return null;
  return {signal: s.signal, status: s.status, evidence: s.evidence, strength: typeof s.strength === "number" ? s.strength : 0,
    as_of: typeof s.as_of === "string" ? s.as_of : null, source_url: typeof s.source_url === "string" && /^https?:\/\//i.test(s.source_url) ? s.source_url : null,
    rule: typeof s.rule === "string" ? s.rule : "", priority: typeof s.priority === "string" ? s.priority : null,
    relevance: typeof s.relevance === "string" ? s.relevance : null, quote: typeof s.quote === "string" ? s.quote : null,
    method: s.method === "ai_verified" ? "ai_verified" : "rules"};
}

// Accept a few likely field names, since the real response shape isn't final.
function toItem(raw: unknown): DiscoverItem | null {
  const o = asObject(raw);
  if (!o || typeof o.domain !== "string") return null;
  const sigRaw = Array.isArray(o.top_signals) ? o.top_signals : Array.isArray(o.signals) ? o.signals : [];
  const top_signals = sigRaw
    .map((s) => (typeof s === "string" ? { signal: s } : asObject(s) && typeof asObject(s)!.signal === "string" ? { signal: String(asObject(s)!.signal), strength: Number(asObject(s)!.strength) || undefined } : null))
    .filter((s): s is { signal: string; strength?: number } => s !== null)
    .slice(0, 3);
  if (!Array.isArray(o.breakdown) || !Array.isArray(o.missing_data) || asObject(o.qualification)?.status !== "match" || typeof o.score !== "number" || typeof o.tier !== "string") return null;
  const q = asObject(o.qualification)!;
  const evidence = (Array.isArray(q.evidence) ? q.evidence : []).flatMap(raw => {
    const e = asObject(raw);
    if (!e || typeof e.requirement !== "string" || typeof e.quote !== "string" || typeof e.verdict !== "string" ||
        typeof e.source_url !== "string" || !/^https?:\/\//i.test(e.source_url)) return [];
    return [{requirement:e.requirement, quote:e.quote, verdict:e.verdict, source_url:e.source_url}];
  });
  const why = o.why_fits ?? o.why ?? o.reason ?? null;
  return {
    action: ["Contact","Research","Watch","Skip"].includes(String(o.action)) ? o.action as DiscoverItem["action"] : undefined,
    action_reason: typeof o.action_reason === "string" ? o.action_reason : undefined,
    assessmentKey: typeof o.assessmentKey === "string" ? o.assessmentKey : undefined,
    domain: o.domain,
    observations: Array.isArray(o.observations) ? o.observations.map(observation).filter((s): s is Signal => s !== null) : undefined,
    signal_strength: typeof o.signal_strength === "number" ? o.signal_strength : undefined,
    signals_status: typeof o.signals_status === "string" ? o.signals_status : undefined,
    priority_matches: typeof o.priority_matches === "number" ? o.priority_matches : undefined,
    breakdown: o.breakdown as DiscoverItem["breakdown"],
    missing_data: o.missing_data.filter((x): x is string => typeof x === "string"),
    data_coverage: typeof o.data_coverage === "number" ? o.data_coverage : null,
    qualification: {status:"match", reason:typeof q.reason === "string" ? q.reason : "", evidence,
      stage:typeof q.stage === "string" ? q.stage : null, date:typeof q.date === "string" ? q.date : null,
      source:typeof q.source === "string" ? q.source : null},
    company: typeof o.company === "string" ? o.company : null,
    score: typeof o.score === "number" ? o.score : null,
    tier: typeof o.tier === "string" ? o.tier : null,
    top_signals,
    why_fits: typeof why === "string" ? why : null,
  };
}

// meta may be a "meta" object or loose top-level fields; read both.
function readMeta(d: Record<string, unknown>): DiscoverMeta | null {
  const m = asObject(d.meta) ?? d;
  const out: DiscoverMeta = {
    counts: asObject(m.counts) as DiscoverMeta["counts"], mapping: asObject(m.mapping) as DiscoverMeta["mapping"],
    rejected: Array.isArray(m.rejected) ? m.rejected.filter(x => typeof x?.domain === "string" && typeof x?.reason === "string") : [],
    research: Array.isArray(m.research) ? m.research.filter(x => typeof x?.domain === "string" && typeof x?.reason === "string") : [],
    icp: asObject(m.icp) as DiscoverMeta["icp"], provider: typeof m.provider === "string" ? m.provider : undefined
  };
  const plan = asObject(m.search_plan);
  if (plan && typeof plan.provider === "string" && typeof plan.reason === "string" && typeof plan.origin === "string") out.search_plan = {provider:plan.provider,reason:plan.reason,origin:plan.origin};
  if (typeof m.cached === "boolean") out.cached = m.cached;
  if (typeof m.clay_results_used === "number") out.clay_results_used = m.clay_results_used;
  if (m.budget !== undefined && m.budget !== null) out.budget = m.budget;
  return Object.keys(out).length ? out : null;
}

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  if (!body) return badRequest({ error: "INVALID_REQUEST", message: "Send a JSON object." });
  const profileId = typeof body.profileId === "string" ? body.profileId : "";
  if (!PROFILE_NAME_RE.test(profileId)) return badRequest({ error: "INVALID_PROFILE_NAME", message: "Pick a saved ICP profile." });
  const limit = Number(body.limit ?? 10);
  if (!Number.isInteger(limit) || limit < 1 || limit > 25) return badRequest({error:"INVALID_LIMIT", message:"Choose 1 to 25 companies."});
  const f = asObject(body.filters) ?? {};
  const filters: DiscoverFilters = {};
  const regions = strings(f.regions, 6);
  if (regions?.length) filters.regions = regions;
  const tiers = strings(f.tiers, 4);
  if (tiers?.length) filters.tiers = tiers;
  const excl = strings(f.exclude_domains, 50);
  if (excl?.length) filters.exclude_domains = excl;
  if (Number(f.min_employees) > 0) filters.min_employees = Math.round(Number(f.min_employees));

  // Sample mode still shows "coming soon": no fake companies, ever.
  if (isSampleRequest(req)) return sampleJson(comingSoon(null, profileId));

  const r = await ariaRequest("/api/v1/companies/discover", "POST", { profileId, limit, filters });
  if (!r.ok) return respond(r);
  const d = asObject(r.data) ?? {};
  const list = Array.isArray(d.results) ? d.results : Array.isArray(d.companies) ? d.companies : null;
  const items = list?.map(toItem);
  if (!items || items.some(x => !x)) return json({error:"BAD_UPSTREAM_REPLY", message:"Discovery returned an unreadable shortlist. Retry this search.", correlation_id:r.correlationId},502);
  const meta = readMeta(d);
  const out: DiscoverResponse = {
    available: true,
    results: items.filter((x): x is DiscoverItem => x !== null).slice(0, limit),
    profile: typeof d.profile === "string" ? d.profile : profileId,
    icp_name: typeof d.icp_name === "string" ? d.icp_name : meta?.icp?.name ?? null,
    correlation_id: typeof d.correlation_id === "string" ? d.correlation_id : String(asObject(d.meta)?.correlation_id ?? r.correlationId ?? ""),
    meta,
  };
  return json(out);
}
