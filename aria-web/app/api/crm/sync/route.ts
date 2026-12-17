// POST /api/crm/sync {domain, profile?, outreach?: {subject, body}} -> aria-mule POST /api/v1/crm/sync.
// Only called after a person clicks "Approve & log to Salesforce": AI agents cannot write to the CRM.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sleep } from "@/lib/server/sample";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  const domain = body && typeof body.domain === "string" ? tidyDomain(body.domain) : "";
  if (!isDomain(domain)) return badRequest({ error: "INVALID_DOMAIN", message: "Send a web domain like stripe.com." });
  const o = asObject(body?.outreach);
  const person = asObject(o?.person);
  const selectedPerson = person && typeof person.id === "string" && /^[A-Za-z0-9]+$/.test(person.id)
    && typeof person.name === "string" && person.name.trim() && typeof person.title === "string" && person.title.trim()
    ? { id: person.id, name: person.name.trim().slice(0, 120), first_name: typeof person.first_name === "string" ? person.first_name.trim().slice(0, 60) : undefined, title: person.title.trim().slice(0, 120), email: typeof person.email === "string" && /^[^\s@<>,;']+@[^\s@<>,;']+\.[^\s@<>,;']+$/.test(person.email.trim()) ? person.email.trim() : null }
    : undefined;
  const outreach = o && typeof o.subject === "string" && typeof o.body === "string" && o.subject.trim() && o.body.trim()
    ? { subject: o.subject.trim().slice(0, 255), body: o.body.trim().slice(0, 5000), ...(selectedPerson ? { person: selectedPerson } : {}) }
    : undefined;
  // No reserved names after AC-026; pass profile through as-is.
  const profile = typeof body?.profile === "string" && body.profile.trim() ? body.profile.trim() : undefined;
  if (isSampleRequest(req)) {
    await sleep(1200);
    return sampleJson({
      account: { id: "001SAMPLE0000001", action: "create", rating: "Hot", url: "https://example.my.salesforce.com/001SAMPLE0000001", duplicates_found: 0 },
      task: { id: "00TSAMPLE0000001", ok: true, error: null, url: "https://example.my.salesforce.com/00TSAMPLE0000001" },
      verdict: { label: "Great fit, reach out now", fit: "strong", timing: "hot" },
      correlation_id: "sample",
    });
  }
  return respond(await ariaRequest("/api/v1/crm/sync", "POST", { domain, assessmentKey: body?.assessmentKey, expectedScore: body?.expectedScore, expectedTier: body?.expectedTier, ...(profile ? { profile } : {}), ...(outreach ? { outreach } : {}) }));
}
