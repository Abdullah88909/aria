// GET /api/companies/suggest?q=Sales -> { available, source, results: [{ name, domain, logoUrl }] }
// Company-name autocomplete from FREE third-party sources only. It never calls the ARIA backend or Clay
// (Clay is only used after the user picks a domain and presses Score).
// Sources, in order:
//   1. Brandfetch Brand Search, ONLY if BRANDFETCH_CLIENT_ID is set (optional, blank by default).
//   2. Clearbit Autocomplete (free, no key; Clearbit's help center lists it as a free tool).
//   3. Wikidata (no key): name search + each company's "official website" (property P856).
// If every source fails or is slow we return { available: false } and the UI offers "use it as a domain".
// Results are never invented: anything without a usable domain is dropped.
import { NextResponse } from "next/server";
import { sharedCache } from "@/lib/server/lru";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Suggestion = { name: string; domain: string; logoUrl: string };
type Result = { source: string; results: Suggestion[] };

const MAX_RESULTS = 7;
const TIMEOUT_MS = 2500;
// 24 hours: company names and domains rarely change.
const cache = sharedCache<Result>("suggest", 500, 24 * 60 * 60 * 1000);

// Base URLs can be overridden (handy for simulating an outage in tests). Not secrets.
const CLEARBIT_URL = process.env.CLEARBIT_SUGGEST_URL || "https://autocomplete.clearbit.com/v1/companies/suggest";
const WIKIDATA_URL = process.env.WIKIDATA_API_URL || "https://www.wikidata.org/w/api.php";
const BRANDFETCH_URL = "https://api.brandfetch.io/v2/search/";
// Wikimedia asks every API client to send a descriptive User-Agent.
const UA = "ARIA-web/1.0 (company autocomplete; server-side, cached)";

async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// "https://www.Salesforce.com/en" -> "salesforce.com"; null when it isn't a usable domain.
function toDomain(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let host = raw.trim();
  try {
    host = new URL(host.includes("://") ? host : `https://${host}`).hostname;
  } catch {
    return null;
  }
  const d = tidyDomain(host).replace(/^www\d?\./, "");
  return isDomain(d) ? d : null;
}

function normalize(rows: { name: unknown; domain: unknown }[]): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const r of rows) {
    const domain = toDomain(r.domain);
    const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 80) : null;
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    out.push({ name: name ?? domain, domain, logoUrl: `/api/logo?domain=${encodeURIComponent(domain)}` });
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}

async function fromBrandfetch(q: string, clientId: string): Promise<Suggestion[]> {
  const data = await getJson(`${BRANDFETCH_URL}${encodeURIComponent(q)}?c=${encodeURIComponent(clientId)}`);
  if (!Array.isArray(data)) throw new Error("unexpected reply");
  return normalize(data.map((r) => ({ name: r?.name, domain: r?.domain })));
}

async function fromClearbit(q: string): Promise<Suggestion[]> {
  const data = await getJson(`${CLEARBIT_URL}?query=${encodeURIComponent(q)}`);
  if (!Array.isArray(data)) throw new Error("unexpected reply");
  return normalize(data.map((r) => ({ name: r?.name, domain: r?.domain })));
}

async function fromWikidata(q: string): Promise<Suggestion[]> {
  const search = (await getJson(
    `${WIKIDATA_URL}?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=10&search=${encodeURIComponent(q)}`,
  )) as { search?: { id: string; label?: string }[] };
  const hits = (search.search ?? []).filter((h) => /^Q\d+$/.test(h.id));
  if (!hits.length) return [];
  const ents = (await getJson(
    `${WIKIDATA_URL}?action=wbgetentities&format=json&props=claims&ids=${hits.map((h) => h.id).join("|")}`,
  )) as { entities?: Record<string, { claims?: Record<string, { mainsnak?: { datavalue?: { value?: unknown } } }[]> }> };
  return normalize(
    hits.map((h) => ({ name: h.label, domain: ents.entities?.[h.id]?.claims?.P856?.[0]?.mainsnak?.datavalue?.value })),
  );
}

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (q.length < 2) return NextResponse.json({ available: true, source: null, results: [] });

  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return NextResponse.json({ available: true, cached: true, ...hit }, { headers: { "Cache-Control": "private, max-age=300" } });

  const clientId = process.env.BRANDFETCH_CLIENT_ID?.trim();
  const sources: [string, () => Promise<Suggestion[]>][] = [
    ...(clientId ? ([["brandfetch", () => fromBrandfetch(q, clientId)]] as [string, () => Promise<Suggestion[]>][]) : []),
    ["clearbit", () => fromClearbit(q)],
    ["wikidata", () => fromWikidata(q)],
  ];
  for (const [source, run] of sources) {
    try {
      const results = await run();
      const value = { source, results };
      cache.set(key, value);
      return NextResponse.json({ available: true, cached: false, ...value }, { headers: { "Cache-Control": "private, max-age=300" } });
    } catch {
      // Try the next source.
    }
  }
  return NextResponse.json({ available: false, results: [], message: "Company suggestions are unavailable right now." }, { headers: { "Cache-Control": "no-store" } });
}
