// GET /api/crm/status -> aria-mule GET /api/v1/crm/status (is Salesforce connected?).
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (isSampleRequest(req)) return sampleJson({ configured: true, connected: true, org_name: "Sample Org (sample)" });
  return respond(await ariaRequest("/api/v1/crm/status", "GET", undefined, 30_000));
}
