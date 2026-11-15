// GET /api/watchlist -> aria-mule GET /api/v1/watchlist. POST {domain, profile?} -> POST /api/v1/watchlist.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleWatch } from "@/lib/server/sample-watch";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (isSampleRequest(req)) return sampleJson({ watchlist: sampleWatch, count: sampleWatch.length, max: 25, max_per_run: "5", schedule: "0 0 13 * * ?", scheduler_enabled: true });
  return respond(await ariaRequest("/api/v1/watchlist", "GET", undefined, 30_000));
}

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  const domain = body && typeof body.domain === "string" ? tidyDomain(body.domain) : "";
  if (!isDomain(domain)) return badRequest({ error: "INVALID_DOMAIN", message: "Send a web domain like stripe.com." });
  const profile = typeof body?.profile === "string" && body.profile !== "default" ? body.profile : undefined;
  if (isSampleRequest(req)) {
    const added = !sampleWatch.some((w) => w.domain === domain);
    if (added) sampleWatch.unshift({ domain, profile: profile ?? null, added_at: new Date().toISOString(), last: null });
    return sampleJson({ domain, watching: true, added }, added ? 201 : 200);
  }
  return respond(await ariaRequest("/api/v1/watchlist", "POST", { domain, ...(profile ? { profile } : {}) }, 30_000));
}
