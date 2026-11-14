// POST /api/icp/score {domains (1-10), profile?} -> aria-mule POST /api/v1/icp/score.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleScore } from "@/lib/server/sample";
import { asObject, badRequest, checkDomains, readJson } from "@/lib/server/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const raw = await readJson(req);
  const check = checkDomains(raw, 10);
  if (!check.ok) return badRequest(check.error);
  const p = asObject(raw)?.profile;
  // "default" means the built-in ICP, which Mule uses when no profile is sent.
  const profile = typeof p === "string" && p.trim() && p.trim() !== "default" ? p.trim().toLowerCase() : undefined;
  if (isSampleRequest(req)) {
    const s = await sampleScore(check.domains, profile);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest("/api/v1/icp/score", "POST", profile ? { domains: check.domains, profile } : { domains: check.domains }));
}
