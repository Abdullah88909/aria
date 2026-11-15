// DELETE /api/watchlist/{domain} -> aria-mule DELETE /api/v1/watchlist/{domain}.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleWatch } from "@/lib/server/sample-watch";
import { badRequest } from "@/lib/server/validate";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(req: Request, ctx: { params: Promise<{ domain: string }> }) {
  const { domain: raw } = await ctx.params;
  const domain = tidyDomain(decodeURIComponent(raw));
  if (!isDomain(domain)) return badRequest({ error: "INVALID_DOMAIN", message: "Send a web domain like stripe.com." });
  if (isSampleRequest(req)) {
    const i = sampleWatch.findIndex((w) => w.domain === domain);
    if (i >= 0) sampleWatch.splice(i, 1);
    return sampleJson({ domain, watching: false });
  }
  return respond(await ariaRequest(`/api/v1/watchlist/${encodeURIComponent(domain)}`, "DELETE", undefined, 30_000));
}
