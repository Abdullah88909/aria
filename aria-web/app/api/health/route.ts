// GET /api/health -> status for the sidebar dot. Calls aria-mule GET /health from the server.
import { checkHealth, isSampleRequest, json } from "@/lib/server/aria";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (isSampleRequest(req)) {
    return json({ state: "sample", message: "Sample mode is on: screens show made-up data and the live API is not called." }, 200, { "X-ARIA-Sample": "true" });
  }
  return json(await checkHealth());
}
