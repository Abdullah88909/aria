// GET /api/icp/profiles -> aria-mule GET /api/v1/icp/profiles (default + saved profiles).
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleProfilesList } from "@/lib/server/sample";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (isSampleRequest(req)) {
    const s = await sampleProfilesList();
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest("/api/v1/icp/profiles", "GET", undefined, 30_000));
}
