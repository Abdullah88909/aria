// Read-only contact lookup. Provider credentials stay on Mule.
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import { isDomain, tidyDomain } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // Employer and people lookups each have a bounded provider timeout.

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  const domain = typeof body?.domain === "string" ? tidyDomain(body.domain) : "";
  const persona = typeof body?.persona === "string" ? body.persona.trim() : "";
  // Reject invalid inputs before any paid employer lookup.
  if (!isDomain(domain) || persona.length < 2 || persona.length > 80) {
    return badRequest({ error: "INVALID_REQUEST", message: "Choose a company domain and a role of 2 to 80 characters." });
  }
  // Explicit sample mode uses fictional contacts and never reaches Apollo.
  if (isSampleRequest(req)) return sampleJson({
    status: "found", has_more: false,
    contacts: [
      { id: "sampleana", name: "Ana Rivera", first_name: "Ana", title: persona, organization: "Sample company", source_url: "https://example.com/sample-ana" },
      { id: "samplesam", name: "Sam Chen", first_name: "Sam", title: persona, organization: "Sample company", source_url: "https://example.com/sample-sam" },
    ],
  });
  return respond(await ariaRequest("/api/v1/outreach/contacts", "POST", { domain, persona }, 30_000));
}
