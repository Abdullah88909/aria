// GET /api/alerts -> aria-mule GET /api/v1/alerts (what changed in watched accounts).
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleAlerts } from "@/lib/server/sample-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (isSampleRequest(req)) return sampleJson({ alerts: sampleAlerts, count: sampleAlerts.length });
  return respond(await ariaRequest("/api/v1/alerts", "GET", undefined, 30_000));
}
