// POST /api/outreach/draft {domain, profile?, persona?, seller?, tone?} -> aria-mule POST /api/v1/outreach/draft.
// Mule builds the evidence, the AI writes, DataWeave's guardrail decides. Nothing is sent from here.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleOutreach } from "@/lib/server/sample";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Optional short text: trimmed and cut, or undefined.
function opt(v: unknown, max: number): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
}

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  const domain = body && typeof body.domain === "string" ? tidyDomain(body.domain) : "";
  if (!isDomain(domain)) return badRequest({ error: "INVALID_DOMAIN", message: "Send a web domain like stripe.com." });
  const profile = opt(body?.profile, 40);
  const out = {
    domain,
    ...(profile && profile !== "default" ? { profile } : {}),
    ...(opt(body?.persona, 80) ? { persona: opt(body?.persona, 80) } : {}),
    ...(opt(body?.seller, 800) ? { seller: opt(body?.seller, 800) } : {}),
    tone: ["concise", "warm", "direct"].includes(String(body?.tone)) ? String(body?.tone) : "concise",
  };
  if (isSampleRequest(req)) {
    const s = await sampleOutreach(domain);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest("/api/v1/outreach/draft", "POST", out));
}
