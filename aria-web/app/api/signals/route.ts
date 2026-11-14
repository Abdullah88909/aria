// POST /api/signals {domains (1-5)} -> aria-mule POST /api/v1/signals.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleSignals } from "@/lib/server/sample";
import { badRequest, checkDomains, readJson } from "@/lib/server/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const check = checkDomains(await readJson(req), 5);
  if (!check.ok) return badRequest(check.error);
  if (isSampleRequest(req)) {
    const s = await sampleSignals(check.domains);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest("/api/v1/signals", "POST", { domains: check.domains }));
}
