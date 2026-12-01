// Small helpers used by both the browser code and the server routes.
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { MatchWarning } from "./types";

// Display the provider's explanation for both current and previously saved warnings.
export function matchWarningText(warning?: MatchWarning | null): string | undefined {
  if (!warning) return undefined;
  const message = typeof warning === "string" ? warning : warning.message;
  return typeof message === "string" && message.trim() ? message : "The company match needs review.";
}

// Join Tailwind class names, letting later classes win over earlier ones ("px-2" then "px-4" -> "px-4").
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Tidy a domain the same way Mule does (icp-batch-validate.dwl): trim, lower-case,
// drop "http(s)://", "www." and anything after the first "/".
export function tidyDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
}

// Same domain rule as Mule: letters/digits/hyphens joined by dots, ending in a 2-63 letter suffix.
const DOMAIN_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export function isDomain(d: string): boolean {
  return d.length <= 253 && DOMAIN_RE.test(d);
}

// 75000 ms -> "1:15"
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// "https://www.example.com/a/b" -> "example.com"
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// 12000 -> "12,000"
export function fmtCount(n: number): string {
  return n.toLocaleString("en-US");
}

// 1500000000 -> "$1.5B"
export function fmtMoney(n: number): string {
  if (n >= 1e9) return `$${+(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${+(n / 1e3).toFixed(1)}K`;
  return `$${n}`;
}

// Remove repeats, keeping the first order.
export function unique<T>(list: T[]): T[] {
  return Array.from(new Set(list));
}
