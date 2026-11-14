// POST /api/companies/discover {profileId, limit, filters} -> aria-mule POST /api/v1/companies/discover.
// That Mule endpoint is PLANNED, not live. If Mule answers 404 or 501 we reply "coming soon"
// (available: false), so this screen lights up by itself once the endpoint ships.
// Honesty rule: this route NEVER invents companies or scores, not even in sample mode.
import { ariaRequest, isSampleRequest, json, respond, sampleJson } from "@/lib/server/aria";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import { PROFILE_NAME_RE } from "@/lib/icp";
import type { DiscoverFilters, DiscoverItem, DiscoverMeta, DiscoverResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Full discovery can take ~2 minutes; allow up to 300 s (the Mule fetch times out at 295 s).
export const maxDuration = 300;

const COMING_SOON = "Company discovery isn't connected yet. The discovery endpoint (POST /api/v1/companies/discover) is planned; this screen switches on automatically once it ships.";

function comingSoon(upstreamStatus: number | null, profile: string): DiscoverResponse {
  return { available: false, results: [], profile, message: COMING_SOON, upstream_status: upstreamStatus };
}

const strings = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80).slice(0, max) : undefined;

// Accept a few likely field names, since the real response shape isn't final.
function toItem(raw: unknown): DiscoverItem | null {
  const o = asObject(raw);
  if (!o || typeof o.domain !== "string") return null;
  const sigRaw = Array.isArray(o.top_signals) ? o.top_signals : Array.isArray(o.signals) ? o.signals : [];
  const top_signals = sigRaw
    .map((s) => (typeof s === "string" ? { signal: s } : asObject(s) && typeof asObject(s)!.signal === "string" ? { signal: String(asObject(s)!.signal), strength: Number(asObject(s)!.strength) || undefined } : null))
    .filter((s): s is { signal: string; strength?: number } => s !== null)
    .slice(0, 3);
  const why = o.why_fits ?? o.why ?? o.reason ?? null;
  return {
    domain: o.domain,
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
  const out: DiscoverMeta = {};
  if (typeof m.cached === "boolean") out.cached = m.cached;
  if (typeof m.clay_results_used === "number") out.clay_results_used = m.clay_results_used;
  if (m.budget !== undefined && m.budget !== null) out.budget = m.budget;
  return Object.keys(out).length ? out : null;
}

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  if (!body) return badRequest({ error: "INVALID_REQUEST", message: "Send a JSON object." });
  const profileId = typeof body.profileId === "string" && body.profileId ? body.profileId : "default";
  if (!PROFILE_NAME_RE.test(profileId)) return badRequest({ error: "INVALID_PROFILE_NAME", message: "Pick a saved ICP profile." });
  const limit = Math.min(50, Math.max(1, Math.round(Number(body.limit) || 10)));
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
  if (!r.ok && (r.status === 404 || r.status === 501)) return json(comingSoon(r.status, profileId));
  if (!r.ok) return respond(r);
  const d = asObject(r.data) ?? {};
  const list = Array.isArray(d.results) ? d.results : Array.isArray(d.companies) ? d.companies : [];
  const out: DiscoverResponse = {
    available: true,
    results: list.map(toItem).filter((x): x is DiscoverItem => x !== null).slice(0, limit),
    profile: typeof d.profile === "string" ? d.profile : profileId,
    icp_name: typeof d.icp_name === "string" ? d.icp_name : null,
    correlation_id: typeof d.correlation_id === "string" ? d.correlation_id : r.correlationId,
    meta: readMeta(d),
  };
  return json(out);
}
