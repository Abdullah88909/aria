// GET / PUT / DELETE /api/icp/profiles/{name} -> aria-mule /api/v1/icp/profiles/{name}.
// PUT body: {"icp": {...}} in the icp.json layout. No names are reserved after AC-026.
import { PROFILE_NAME_RE } from "@/lib/icp";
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
  if (isSampleRequest(req)) {
    const s = await sampleProfileDelete(name);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest(`/api/v1/icp/profiles/${encodeURIComponent(name)}`, "DELETE", undefined, 30_000));
}
