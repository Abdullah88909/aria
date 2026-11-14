// GET /api/logo?domain=stripe.com -> the site's icon (PNG/ICO), or 404 so the UI shows a letter avatar.
// Proxied through this server (cached) so: the browser only talks to this app, a missing icon is a clean 404
// (the upstream sends a grey placeholder image with its 404, which a browser would otherwise display),
// and repeat views are served from memory. Source: DuckDuckGo's public icon service (no key).
import { sharedCache } from "@/lib/server/lru";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ICON_URL = process.env.LOGO_ICON_URL || "https://icons.duckduckgo.com/ip3/";
const MAX_BYTES = 100_000;
// Found icons for a day; "no icon" answers for 6 hours.
const cache = sharedCache<{ body: ArrayBuffer; type: string } | null>("logo", 400, 24 * 60 * 60 * 1000);

function notFound() {
  return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=21600" } });
}

export async function GET(req: Request) {
  const domain = tidyDomain(new URL(req.url).searchParams.get("domain") ?? "");
  if (!isDomain(domain)) return new Response(null, { status: 400 });

  let hit = cache.get(domain);
  if (hit === undefined) {
    hit = null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    try {
      const res = await fetch(`${ICON_URL}${domain}.ico`, { signal: ctrl.signal, cache: "no-store" });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && type.startsWith("image/")) {
        const body = await res.arrayBuffer();
        if (body.byteLength > 0 && body.byteLength <= MAX_BYTES) hit = { body, type };
      }
      cache.set(domain, hit, hit ? undefined : 6 * 60 * 60 * 1000);
    } catch {
      // Network trouble: don't cache, just fall back to the letter avatar this time.
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    } finally {
      clearTimeout(timer);
    }
  }
  if (!hit) return notFound();
  return new Response(hit.body, {
    headers: { "Content-Type": hit.type, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
