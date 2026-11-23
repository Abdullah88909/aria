// POST /api/account/create {domain, company, score?, tier?} -> aria-mule POST /api/v1/account/create.
// Called only after a person clicks "Save to Salesforce" in the discover results panel.
// Idempotent: same domain -> updates the existing Account; new domain -> creates one.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import { isDomain, tidyDomain } from "@/lib/utils";
import type { AccountCreateResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  const domain = body && typeof body.domain === "string" ? tidyDomain(body.domain) : "";
  if (!isDomain(domain)) return badRequest({ error: "INVALID_DOMAIN", message: "Send a web domain like stripe.com." });
  const company = typeof body?.company === "string" ? body.company.trim() : "";
  if (!company) return badRequest({ error: "INVALID_REQUEST", message: "Field company is required." });
  const score = typeof body?.score === "number" ? body.score : null;
  const tier = typeof body?.tier === "string" ? body.tier : null;

  if (isSampleRequest(req)) {
    return sampleJson({
      action: "created",
      account_id: "001SAMPLE0000001",
      url: "https://example.my.salesforce.com/001SAMPLE0000001",
      correlation_id: "sample",
    });
  }

  return respond(await ariaRequest("/api/v1/account/create", "POST", { domain, company, score, tier }));
}
