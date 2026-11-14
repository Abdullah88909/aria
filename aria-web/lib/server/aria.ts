// SERVER ONLY. The one place that talks to the aria-mule Experience API on CloudHub.
// It reads the URL and Anypoint client credentials from process.env (never NEXT_PUBLIC_),
// adds them as headers, and turns every failure into the same small error shape.
// Never import this file from a "use client" component.
import { NextResponse } from "next/server";
import type { ApiError, HealthInfo } from "../types";

// Mule's longest replies take up to 300 s (CloudHub's limit); stop waiting a little before that.
export const UPSTREAM_TIMEOUT_MS = 295_000;

// Read settings on every request so a changed .env.local is picked up after a restart.
export function readConfig() {
  const url = (process.env.ARIA_URL || "").trim().replace(/\/+$/, "");
  const id = (process.env.ARIA_CLIENT_ID || "").trim();
  const secret = (process.env.ARIA_CLIENT_SECRET || "").trim();
  return { url, id, secret, configured: Boolean(url && id && secret) };
}

// Names (never values) of the settings that are still blank.
function missingSettings(): string[] {
  const c = readConfig();
  const missing: string[] = [];
  if (!c.url) missing.push("ARIA_URL");
  if (!c.id) missing.push("ARIA_CLIENT_ID");
  if (!c.secret) missing.push("ARIA_CLIENT_SECRET");
  return missing;
}

export function notConfiguredError(): ApiError {
  return {
    error: "NOT_CONFIGURED",
    message: "ARIA isn't connected yet. Fill in the blank settings in aria-web/.env.local and restart the dev server.",
    missing: missingSettings(),
  };
}

// The browser asked for sample data (header set by lib/client.ts when Sample mode is on).
export function isSampleRequest(req: Request): boolean {
  return req.headers.get("x-aria-sample") === "1";
}

// JSON reply that is never cached.
export function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

// Sample reply, clearly labelled with the X-ARIA-Sample header.
export function sampleJson(body: unknown, status = 200) {
  return json(body, status, { "X-ARIA-Sample": "true" });
}

export type AriaResult =
  | { ok: true; status: number; data: unknown; correlationId: string | null }
  | { ok: false; status: number; error: ApiError };

// Friendly defaults for Mule's error codes.
const DEFAULT_MESSAGES: Record<string, string> = {
  NOT_FOUND: "That route or item doesn't exist on the ARIA backend.",
  INTERNAL_ERROR: "The ARIA backend hit an unexpected error.",
  CLAY_FAILED: "The Clay company lookup failed.",
  SEARCH_FAILED: "The web search provider failed.",
  AI_PROVIDER_ERROR: "The AI model provider returned an error.",
  AI_PROVIDER_TIMEOUT: "The AI model took too long to answer.",
  AI_PROVIDER_UNREACHABLE: "The AI model provider could not be reached.",
  EMPTY_MODEL_ANSWER: "The AI returned an empty answer.",
  TOOL_ROUNDS_EXCEEDED: "The AI kept asking for more searches and was stopped.",
};

// Turn any Mule error body into { error, message, correlation_id, ... }.
function normalizeError(status: number, data: unknown, correlationId: string | null): ApiError {
  const obj = (data && typeof data === "object" && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
  // API Manager's Client ID Enforcement answers 401 {"error":"Authentication denied."} before Mule code runs.
  if (status === 401 || status === 403) {
    return {
      error: "UNAUTHORIZED",
      message: "The API gateway rejected the request. Check the client ID and secret in .env.local.",
      correlation_id: correlationId,
    };
  }
  if (status === 429 && !(typeof obj.error === "string" && /^[A-Z0-9_]+$/.test(obj.error))) {
    return { error: "RATE_LIMITED", message: "Too many requests to the ARIA backend. Wait a moment and try again.", correlation_id: correlationId };
  }
  let code = typeof obj.error === "string" ? obj.error : `HTTP_${status}`;
  let message = typeof obj.message === "string" ? obj.message : null;
  // Some gateway errors put a sentence in "error"; keep it as the message.
  if (/\s/.test(code)) {
    message = message ?? code;
    code = `HTTP_${status}`;
  }
  return {
    ...obj,
    error: code,
    message: message ?? DEFAULT_MESSAGES[code] ?? `The ARIA backend answered with HTTP ${status}.`,
    correlation_id: typeof obj.correlation_id === "string" ? obj.correlation_id : correlationId,
  };
}

// fetch() that gives up after timeoutMs.
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Call the ARIA backend. path is like "/api/v1/icp/score".
export async function ariaRequest(
  path: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  body?: unknown,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
): Promise<AriaResult> {
  const cfg = readConfig();
  if (!cfg.configured) return { ok: false, status: 503, error: notConfiguredError() };
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}${path}`,
      {
        method,
        headers: {
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          // Client ID Enforcement headers. Values come from env vars and never leave the server.
          client_id: cfg.id,
          client_secret: cfg.secret,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
      },
      timeoutMs,
    );
    const correlationId = res.headers.get("x-correlation-id");
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = null;
    }
    if (!res.ok) return { ok: false, status: res.status, error: normalizeError(res.status, data, correlationId) };
    if (data === null) {
      return { ok: false, status: 502, error: { error: "BAD_UPSTREAM_REPLY", message: "The ARIA backend answered, but not with JSON.", correlation_id: correlationId } };
    }
    return { ok: true, status: res.status, data, correlationId };
  } catch (e) {
    const aborted = e instanceof Error && e.name === "AbortError";
    return aborted
      ? { ok: false, status: 504, error: { error: "UPSTREAM_TIMEOUT", message: `The ARIA backend didn't answer within ${Math.round(timeoutMs / 1000)} seconds.` } }
      : { ok: false, status: 502, error: { error: "UPSTREAM_UNREACHABLE", message: "Couldn't reach the ARIA backend. Check ARIA_URL and your internet connection." } };
  }
}

// Send an AriaResult back to the browser, keeping Mule's status code.
export function respond(result: AriaResult) {
  if (result.ok) return json(result.data, result.status, result.correlationId ? { "X-Correlation-ID": result.correlationId } : {});
  return json({ ...result.error, status: result.status }, result.status);
}

// Status for the little dot in the sidebar.
export async function checkHealth(): Promise<HealthInfo> {
  const cfg = readConfig();
  if (!cfg.url) return { state: "not_configured", message: "ARIA_URL is not set in .env.local." };
  if (!cfg.configured) {
    // No credentials: just check the CloudHub app answers at all (it will say 401).
    try {
      const res = await fetchWithTimeout(`${cfg.url}/health`, { method: "GET", cache: "no-store" }, 10_000);
      return {
        state: "not_configured",
        upstream_status: res.status,
        message: `Backend is reachable (HTTP ${res.status} without credentials). Add the client ID and secret to use it.`,
      };
    } catch {
      return { state: "down", message: "The backend didn't answer within 10 seconds." };
    }
  }
  const r = await ariaRequest("/health", "GET", undefined, 15_000);
  if (r.ok) {
    const d = (r.data ?? {}) as Record<string, unknown>;
    return {
      state: "up",
      upstream_status: r.status,
      message: `ARIA backend is up (status: ${String(d.status ?? "ok")}).`,
      application: typeof d.application === "string" ? d.application : null,
      correlation_id: typeof d.correlation_id === "string" ? d.correlation_id : r.correlationId,
    };
  }
  if (r.error.error === "UNAUTHORIZED") return { state: "unauthorized", upstream_status: r.status, message: r.error.message ?? "Credentials rejected." };
  return { state: "down", upstream_status: r.status, message: r.error.message ?? r.error.error };
}
