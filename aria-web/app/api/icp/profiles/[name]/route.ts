// GET / PUT / DELETE /api/icp/profiles/{name} -> aria-mule /api/v1/icp/profiles/{name}.
// PUT body: {"icp": {...}} in the icp.json layout. "default" is read-only (Mule refuses PUT/DELETE).
import { PROFILE_NAME_RE, RESERVED_PROFILE_NAMES } from "@/lib/icp";
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleProfileDelete, sampleProfileGet, sampleProfilePut } from "@/lib/server/sample";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import type { Icp } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ name: string }> };

// Same name rule as Mule (icp-profile-name.dwl). Returns the tidy name or null.
async function nameFrom(ctx: Ctx): Promise<string | null> {
  const { name } = await ctx.params;
  const n = decodeURIComponent(name).trim().toLowerCase();
  return PROFILE_NAME_RE.test(n) ? n : null;
}

const BAD_NAME = { error: "INVALID_PROFILE_NAME", message: "A profile name is 2-40 lower-case letters, digits or hyphens, starting with a letter or digit." };

export async function GET(req: Request, ctx: Ctx) {
  const name = await nameFrom(ctx);
  if (!name) return badRequest(BAD_NAME);
  if (isSampleRequest(req)) {
    const s = await sampleProfileGet(name);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest(`/api/v1/icp/profiles/${encodeURIComponent(name)}`, "GET", undefined, 30_000));
}

export async function PUT(req: Request, ctx: Ctx) {
  const name = await nameFrom(ctx);
  if (!name) return badRequest(BAD_NAME);
  // The built-in ICP can't be changed; say so without a round trip to Mule.
  if (RESERVED_PROFILE_NAMES.includes(name)) return badRequest({ error: "ICP_PROFILE_RESERVED", message: "That name is reserved. Save your profile under another name." });
  const body = asObject(await readJson(req));
  const icp = asObject(body?.icp) ?? body;
  if (!icp) return badRequest({ error: "INVALID_REQUEST", message: 'Send JSON like {"icp": {...}}.' });
  if (isSampleRequest(req)) {
    const s = await sampleProfilePut(name, icp as unknown as Icp);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest(`/api/v1/icp/profiles/${encodeURIComponent(name)}`, "PUT", { icp }, 30_000));
}

export async function DELETE(req: Request, ctx: Ctx) {
  const name = await nameFrom(ctx);
  if (!name) return badRequest(BAD_NAME);
  // The built-in ICP can't be changed; say so without a round trip to Mule.
  if (RESERVED_PROFILE_NAMES.includes(name)) return badRequest({ error: "ICP_PROFILE_RESERVED", message: "That name is reserved. Save your profile under another name." });
  if (isSampleRequest(req)) {
    const s = await sampleProfileDelete(name);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest(`/api/v1/icp/profiles/${encodeURIComponent(name)}`, "DELETE", undefined, 30_000));
}
