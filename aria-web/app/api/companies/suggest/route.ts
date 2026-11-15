// GET /api/companies/suggest?q=Decagon -> { available, source, results: [{ name, domain, logoUrl, via? }] }
// Company-name autocomplete from FREE third-party sources plus a live website check.
// It never calls the ARIA backend or Clay (Clay is only used after the user picks a domain and presses Score).
// How a query is resolved (results are merged and de-duplicated by domain):
//   1. If the text is a domain or URL, fetch that homepage and use its title as the top result.
//   2. If the text looks like a name (3+ characters), try name.com / .ai / .io / .co / .so / .dev / .app
//      and keep live sites whose title matches, skipping parked or "for sale" pages.
//   3. Clearbit Autocomplete (free, no key), then Brandfetch if BRANDFETCH_CLIENT_ID is set, then Wikidata (CC0).
// Ranking: exact typed domain, close directory matches, websites we found, other directory hits, Wikidata.
// If every source fails we return { available: false } and the UI offers "Use <name>.com".
import { NextResponse } from "next/server";
import { sharedCache } from "@/lib/server/lru";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Via = "directory" | "website" | "wikidata" | "typed";
type Suggestion = { name: string; domain: string; logoUrl: string; via?: "website" };
type Ranked = { name: string; domain: string; logoUrl: string; via: Via; rank: number };
type Result = { source: string; results: Suggestion[] };

const MAX_RESULTS = 7;
const DIR_TIMEOUT_MS = 2500;
const PAGE_TIMEOUT_MS = 2000;
const PROBE_TIMEOUT_MS = 1500;
const PROBE_BUDGET_MS = 2500;
const PAGE_BYTES = 64 * 1024;
const HIT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 60 * 60 * 1000;
const FAIL_TTL_MS = 2 * 60 * 1000;
const RATE_MAX = 40;
const RATE_WINDOW_MS = 60 * 1000;
const TLDS = ["com", "ai", "io", "co", "so", "dev", "app"] as const;

// 24 h for hits; misses use a shorter TTL when we call cache.set.
const cache = sharedCache<Result>("suggest-v2", 500, HIT_TTL_MS);

// Base URLs can be overridden (handy for simulating an outage in tests). Not secrets.
const CLEARBIT_URL = process.env.CLEARBIT_SUGGEST_URL || "https://autocomplete.clearbit.com/v1/companies/suggest";
const WIKIDATA_URL = process.env.WIKIDATA_API_URL || "https://www.wikidata.org/w/api.php";
const BRANDFETCH_URL = "https://api.brandfetch.io/v2/search/";
// Wikimedia asks every API client to send a descriptive User-Agent.
const UA_API = "ARIA-web/1.0 (company autocomplete; server-side, cached)";
const UA_PAGE = "ARIA-web/1.0 (company autocomplete; fetching public homepage title)";

const PARKED =
  /domain is for sale|this domain(?: name)? is for sale|\bis for sale\b|buy this domain|parked domain|sedoparking|\bsedo\b|dan\.com|afternic|hugedomains|godaddy parking|parkingcrew|is registered and for sale|for sale at godaddy|bodis\.com|domainmarket|namepros|undeveloped\.com|\bspaceship\b/i;
const GENERIC_TITLE =
  /^(just a moment|attention required|access denied|forbidden|redirecting|loading|home|index|welcome|website|domain|new site|coming soon|under construction)\b/i;

function logoUrl(domain: string) {
  return `/api/logo?domain=${encodeURIComponent(domain)}`;
}

function asSuggestion(name: string, domain: string, via: Via): Ranked {
  const rank = via === "typed" ? 0 : via === "directory" ? 1 : via === "website" ? 2 : 4;
  return { name: name.trim().slice(0, 80) || domain, domain, logoUrl: logoUrl(domain), via, rank };
}

// Wait at most `ms`, then return the fallback (the other work may still finish in the background).
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), DIR_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": UA_API, ...headers },
      signal: ctrl.signal,
      cache: "no-store",
    });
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

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function attr(html: string, key: string): string | null {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']+)["']`, "i"));
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${key}["']`, "i"));
  const m = a || b;
  return m ? decodeEntities(m[1]) : null;
}

function pageTitle(html: string): { siteName: string; title: string } {
  const siteName = attr(html, "og:site_name") ?? "";
  const ogTitle = attr(html, "og:title") ?? "";
  const t = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  const title = ogTitle || (t ? decodeEntities(t[1]) : "");
  return { siteName, title };
}

function pickName(siteName: string, title: string, fallback: string): string {
  const site = siteName.replace(GENERIC_TITLE, "").trim();
  if (site && !GENERIC_TITLE.test(site)) return site;
  const clean = title.split(/\s+[|\-–—•·:]\s+/)[0]?.trim() || title;
  if (clean && !GENERIC_TITLE.test(clean)) return clean;
  return fallback;
}

async function readLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const next = size + value.byteLength > maxBytes ? value.subarray(0, maxBytes - size) : value;
      chunks.push(next);
      size += next.byteLength;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* ignore */
    }
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
}

type Page = { domain: string; status: number; html: string };

async function fetchHomepage(domain: string, timeoutMs: number, signal?: AbortSignal): Promise<Page | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onOuter = () => ctrl.abort();
  signal?.addEventListener("abort", onOuter);
  try {
    const res = await fetch(`https://${domain}`, {
      method: "GET",
      redirect: "follow",
      signal: ctrl.signal,
      headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": UA_PAGE },
      cache: "no-store",
    });
    if (res.status < 200 || res.status >= 400) return null;
    const html = await readLimited(res, PAGE_BYTES);
    const finalDomain = toDomain(res.url) ?? domain;
    return { domain: finalDomain, status: res.status, html };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onOuter);
  }
}

function isParked(page: Page): boolean {
  if (PARKED.test(page.html)) return true;
  if (PARKED.test(page.domain)) return true;
  return false;
}

function slugify(q: string): string {
  return q
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function folded(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// A loose "does this page / name mention what the user typed?" check.
function looseMatch(query: string, ...parts: string[]): boolean {
  const q = folded(query);
  const slug = slugify(query);
  if (slug.length < 3 && q.length < 3) return false;
  const hay = folded(parts.filter(Boolean).join(" "));
  const compact = hay.replace(/ /g, "");
  if (!hay) return false;
  if (slug.length >= 3 && compact.includes(slug)) return true;
  if (q && hay.includes(q)) return true;
  const tokens = q.split(" ").filter((t) => t.length >= 2);
  return tokens.length > 0 && tokens.every((t) => hay.includes(t) || compact.includes(t));
}

function normalizeRows(rows: { name: unknown; domain: unknown }[], via: Via, limit = MAX_RESULTS): Ranked[] {
  const seen = new Set<string>();
  const out: Ranked[] = [];
  for (const r of rows) {
    const domain = toDomain(r.domain);
    const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 80) : null;
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    out.push(asSuggestion(name ?? domain, domain, via));
    if (out.length >= limit) break;
  }
  return out;
}

async function fromBrandfetch(q: string, clientId: string): Promise<Ranked[]> {
  const data = await getJson(`${BRANDFETCH_URL}${encodeURIComponent(q)}?c=${encodeURIComponent(clientId)}`);
  if (!Array.isArray(data)) throw new Error("unexpected reply");
  return normalizeRows(data.map((r) => ({ name: r?.name, domain: r?.domain })), "directory");
}

async function fromClearbit(q: string): Promise<Ranked[]> {
  const data = await getJson(`${CLEARBIT_URL}?query=${encodeURIComponent(q)}`);
  if (!Array.isArray(data)) throw new Error("unexpected reply");
  return normalizeRows(data.map((r) => ({ name: r?.name, domain: r?.domain })), "directory");
}

const ORG_HINT =
  /\b(compan(y|ies)|corporation|business|enterprise|firm|brand|manufacturer|retailer|provider|vendor|startup|conglomerate|bank|insurer|airline|operator|organi[sz]ation|nonprofit|hospital|health ?(care|system)|universit|software|platform|developer|publisher|subsidiary|group|chain|maker|producer)\b/i;

// Official website must be a homepage (no deep path), e.g. not twitter.com/some/page.
function homepage(v: unknown): unknown {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    return u.pathname.replace(/\/+$/, "").split("/").length <= 2 ? v : null;
  } catch {
    return null;
  }
}

async function fromWikidata(q: string): Promise<Ranked[]> {
  const search = (await getJson(
    `${WIKIDATA_URL}?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=10&search=${encodeURIComponent(q)}`,
  )) as { search?: { id: string; label?: string; description?: string }[] };
  // Wikidata search returns any kind of item; keep ones described as an organization.
  const hits = (search.search ?? []).filter((h) => /^Q\d+$/.test(h.id) && ORG_HINT.test(h.description ?? ""));
  if (!hits.length) return [];
  const ents = (await getJson(
    `${WIKIDATA_URL}?action=wbgetentities&format=json&props=claims&ids=${hits.map((h) => h.id).join("|")}`,
  )) as { entities?: Record<string, { claims?: Record<string, { mainsnak?: { datavalue?: { value?: unknown } } }[]> }> };
  return normalizeRows(
    hits.map((h) => ({ name: h.label, domain: homepage(ents.entities?.[h.id]?.claims?.P856?.[0]?.mainsnak?.datavalue?.value) })),
    "wikidata",
  );
}

// The first label of "acme.co.uk" is "acme"; "suno.com.br" is treated as a two-part public suffix.
function domainLabel(domain: string): string {
  const parts = domain.split(".");
  if (parts.length >= 3 && /^(co|com|org|net|gov|ac)$/.test(parts[parts.length - 2] ?? "")) {
    return parts[parts.length - 3] ?? parts[0] ?? "";
  }
  return parts[0] ?? "";
}

// Keep a probed site only if the final host is still slug.something (drop redirects to other brands).
function apexIfSlug(domain: string, slug: string): string | null {
  const d = domain.replace(/^www\d?\./, "");
  const parts = d.split(".");
  if (parts[0] !== slug) return null;
  if (domainLabel(d) !== slug) return null;
  return d;
}

// Preferred public suffixes first, so decagon.ai beats decagon.tech and suno.com beats suno.com.br.
const TLD_SCORE: Record<string, number> = { com: 0, ai: 1, io: 2, app: 3, dev: 4, co: 5, so: 6 };
function tldScore(domain: string): number {
  return TLD_SCORE[domain.split(".").pop() ?? ""] ?? 20;
}

function isClose(q: string, domain: string): boolean {
  const slug = slugify(q);
  return slug.length >= 3 && domainLabel(domain) === slug && domain.split(".")[0] === slug;
}

async function lookupTyped(domain: string): Promise<Ranked> {
  const page = await fetchHomepage(domain, PAGE_TIMEOUT_MS);
  if (!page || isParked(page)) {
    return asSuggestion(domain, domain, "typed");
  }
  const { siteName, title } = pageTitle(page.html);
  return asSuggestion(pickName(siteName, title, page.domain), page.domain, "typed");
}

async function probeWebsites(q: string): Promise<Ranked[]> {
  const slug = slugify(q);
  if (slug.length < 3) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_BUDGET_MS);
  try {
    const settled = await Promise.allSettled(
      TLDS.map(async (tld) => {
        const page = await fetchHomepage(`${slug}.${tld}`, PROBE_TIMEOUT_MS, ctrl.signal);
        if (!page || isParked(page)) return null;
        const finalDomain = apexIfSlug(page.domain, slug);
        if (!finalDomain) return null;
        const { siteName, title } = pageTitle(page.html);
        if (GENERIC_TITLE.test(siteName) && GENERIC_TITLE.test(title)) return null;
        if (PARKED.test(`${siteName} ${title}`)) return null;
        const display = pickName(siteName, title, finalDomain);
        // Match on the name we would show, not a long title that happens to mention the word.
        if (!looseMatch(q, siteName, display)) return null;
        return asSuggestion(display, finalDomain, "website");
      }),
    );
    const seen = new Set<string>();
    const out: Ranked[] = [];
    for (const row of settled) {
      if (row.status !== "fulfilled" || !row.value) continue;
      if (seen.has(row.value.domain)) continue;
      seen.add(row.value.domain);
      out.push(row.value);
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

// One bucket per IP: at most RATE_MAX lookups per minute.
const rates = sharedCache<{ n: number; start: number }>("suggest-rate", 400, RATE_WINDOW_MS);

function allow(ip: string): boolean {
  const now = Date.now();
  const cur = rates.get(ip);
  if (!cur || now - cur.start >= RATE_WINDOW_MS) {
    rates.set(ip, { n: 1, start: now }, RATE_WINDOW_MS);
    return true;
  }
  if (cur.n >= RATE_MAX) return false;
  rates.set(ip, { n: cur.n + 1, start: cur.start }, RATE_WINDOW_MS - (now - cur.start));
  return true;
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "local";
  return req.headers.get("x-real-ip")?.trim() || "local";
}

// A domain or URL the user typed themselves (has a dot, or starts with http).
function typedDomain(q: string): string | null {
  const raw = q.trim();
  if (/^https?:\/\//i.test(raw) || (raw.includes(".") && !/\s/.test(raw))) return toDomain(raw);
  return null;
}

function merge(groups: Ranked[][]): Suggestion[] {
  const seen = new Set<string>();
  const flat = groups.flat().sort((a, b) => a.rank - b.rank);
  const out: Suggestion[] = [];
  for (const row of flat) {
    if (seen.has(row.domain)) continue;
    seen.add(row.domain);
    const item: Suggestion = { name: row.name, domain: row.domain, logoUrl: row.logoUrl };
    if (row.via === "website") item.via = "website";
    out.push(item);
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}

function publicSource(parts: string[]): string {
  const uniq = [...new Set(parts.filter(Boolean))];
  if (uniq.length === 0) return "none";
  if (uniq.length === 1) return uniq[0]!;
  return "mixed";
}

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (q.length < 2) return NextResponse.json({ available: true, source: null, results: [] });

  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return NextResponse.json({ available: true, cached: true, ...hit }, { headers: { "Cache-Control": "private, max-age=300" } });

  if (!allow(clientIp(req))) {
    return NextResponse.json(
      { available: false, results: [], message: "Too many searches. Try again in a moment." },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "30" } },
    );
  }

  const typed = typedDomain(q);
  const clientId = process.env.BRANDFETCH_CLIENT_ID?.trim();

  const dirPromise = Promise.all([
    fromClearbit(q).then((rows) => ({ ok: true as const, source: "clearbit", rows }), () => ({ ok: false as const, source: "clearbit", rows: [] as Ranked[] })),
    clientId
      ? fromBrandfetch(q, clientId).then((rows) => ({ ok: true as const, source: "brandfetch", rows }), () => ({ ok: false as const, source: "brandfetch", rows: [] as Ranked[] }))
      : Promise.resolve({ ok: true as const, source: "brandfetch", rows: [] as Ranked[] }),
  ]);

  const wikiPromise = withTimeout(
    fromWikidata(q).then((rows) => ({ ok: true as const, rows }), () => ({ ok: false as const, rows: [] as Ranked[] })),
    DIR_TIMEOUT_MS,
    { ok: false as const, rows: [] as Ranked[] },
  );
  const typedPromise = typed ? lookupTyped(typed) : Promise.resolve(null);
  const probePromise = typed ? Promise.resolve([] as Ranked[]) : probeWebsites(q);

  const [dirParts, wikiPart, typedRow, probes] = await Promise.all([dirPromise, wikiPromise, typedPromise, probePromise]);
  const directory = dirParts.flatMap((p) => p.rows);
  const wikidata = wikiPart.rows;
  // Close = the domain label is exactly what was typed (decagon.ai, not decagonhq.com).
  // Directory and website close-matches share a bucket, sorted by common TLDs first.
  const close = [...directory, ...probes]
    .filter((s) => isClose(q, s.domain))
    .sort((a, b) => tldScore(a.domain) - tldScore(b.domain) || a.domain.localeCompare(b.domain))
    .map((s) => ({ ...s, rank: 1 }));
  const looseDir = directory.filter((s) => !isClose(q, s.domain)).map((s) => ({ ...s, rank: 3 }));
  const looseWeb = probes.filter((s) => !isClose(q, s.domain)).map((s) => ({ ...s, rank: 2 }));
  const wiki = wikidata.map((s) => ({ ...s, rank: 4 }));
  const typedList = typedRow ? [{ ...typedRow, rank: 0 }] : [];

  const results = merge([typedList, close, looseWeb, looseDir, wiki]);
  const sources: string[] = [];
  if (typedRow) sources.push("typed");
  for (const part of dirParts) if (part.rows.length) sources.push(part.source);
  if (probes.length) sources.push("website");
  if (wikidata.length) sources.push("wikidata");

  if (results.length) {
    const value = { source: publicSource(sources), results };
    cache.set(key, value, HIT_TTL_MS);
    return NextResponse.json({ available: true, cached: false, ...value }, { headers: { "Cache-Control": "private, max-age=300" } });
  }

  // "Unavailable" only when the directory/wiki calls failed and we also found no websites.
  const allFailed = !typed && dirParts.filter((p) => p.source === "clearbit" || (clientId && p.source === "brandfetch")).every((p) => !p.ok) && !wikiPart.ok && probes.length === 0;
  if (allFailed) {
    const value = { source: "none", results: [] as Suggestion[] };
    cache.set(key, value, FAIL_TTL_MS);
    return NextResponse.json(
      { available: false, cached: false, results: [], message: "Company suggestions are unavailable right now." },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const value = { source: publicSource(sources), results: [] as Suggestion[] };
  cache.set(key, value, MISS_TTL_MS);
  return NextResponse.json({ available: true, cached: false, ...value }, { headers: { "Cache-Control": "private, max-age=60" } });
}
