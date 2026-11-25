// Browser-side helper for calling THIS app's server routes (never Mule directly).
// The browser only ever talks to /api/... on this Next.js app, so no credentials are needed here.
import type { ApiError } from "./types";

export const SAMPLE_KEY = "aria:sample";
export const SAMPLE_EVENT = "aria-sample-change";

// Sample mode is a browser setting (localStorage) so the demo screens work without credentials.
export function isSampleMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    // A ?sample=1 link turns it on right away (page effects can run before the banner's effect).
    if (new URLSearchParams(window.location.search).get("sample") === "1") {
      window.localStorage.setItem(SAMPLE_KEY, "1");
      return true;
    }
    return window.localStorage.getItem(SAMPLE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSampleMode(on: boolean) {
  try {
    // Consume the demo link so it cannot undo the user’s explicit mode switch.
    const url = new URL(window.location.href);
    if (url.searchParams.has("sample")) {
      url.searchParams.delete("sample");
      window.history.replaceState(window.history.state, "", url);
    }
    if (on) window.localStorage.setItem(SAMPLE_KEY, "1");
    else window.localStorage.removeItem(SAMPLE_KEY);
  } catch {
    /* private mode: ignore */
  }
  window.dispatchEvent(new Event(SAMPLE_EVENT));
}

export type ApiResult<T> =
  | { ok: true; status: number; data: T; sample: boolean }
  | { ok: false; status: number; error: ApiError; sample: boolean };

// Call one of our routes and always get back { ok, data } or { ok: false, error } in the one error shape.
export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  // Ask the server for sample data instead of a live call.
  if (isSampleMode()) headers["x-aria-sample"] = "1";
  try {
    const res = await fetch(path, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: "no-store",
    });
    const sample = res.headers.get("X-ARIA-Sample") === "true";
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const e = (data && typeof data === "object" ? data : {}) as ApiError;
      return { ok: false, status: res.status, sample, error: { ...e, error: typeof e.error === "string" ? e.error : `HTTP_${res.status}`, status: res.status } };
    }
    return { ok: true, status: res.status, data: data as T, sample };
  } catch {
    return { ok: false, status: 0, sample: false, error: { error: "NETWORK", message: "Couldn't reach the ARIA web server. Is `npm run dev` still running?" } };
  }
}
