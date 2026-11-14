// SERVER ONLY. Small checks on request bodies before anything is sent to Mule.
import type { ApiError } from "../types";
import { isDomain, tidyDomain, unique } from "../utils";
import { json } from "./aria";

// Read a JSON body; anything unreadable becomes null.
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

// A plain object, or null.
export function asObject(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

// Check {"domains": [...]} the same way Mule does (icp-batch-validate.dwl).
export function checkDomains(body: unknown, max: number): { ok: true; domains: string[] } | { ok: false; error: ApiError } {
  const obj = asObject(body);
  const list = obj && Array.isArray(obj.domains) ? obj.domains : null;
  if (!list) return { ok: false, error: { error: "INVALID_REQUEST", message: 'Send JSON like {"domains": ["stripe.com"]}.' } };
  if (list.length < 1 || list.length > max) return { ok: false, error: { error: "INVALID_REQUEST", message: `domains must hold 1 to ${max} entries.` } };
  const tidied = list.map((d) => (typeof d === "string" ? tidyDomain(d) : ""));
  const bad = list.filter((_, i) => !isDomain(tidied[i])).map((d) => String(d).slice(0, 60));
  if (bad.length) return { ok: false, error: { error: "INVALID_DOMAIN", message: "Each entry must be a web domain like example.com.", invalid: bad } };
  return { ok: true, domains: unique(tidied) };
}

export function badRequest(error: ApiError) {
  return json({ ...error, status: 400 }, 400);
}
