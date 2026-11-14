"use client";
// Sample mode: a clearly bannered way to view every screen with made-up data (no credentials needed).
import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";
import { SAMPLE_EVENT, isSampleMode, setSampleMode } from "@/lib/client";

// React hook: is sample mode on? Updates when it is switched anywhere on the page.
export function useSampleMode(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(isSampleMode());
    read();
    window.addEventListener(SAMPLE_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(SAMPLE_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return [on, setSampleMode];
}

// "?sample=1" in any URL turns sample mode on ("?sample=0" turns it off). Handy for demo links.
export function SampleModeFromUrl() {
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("sample");
    if (v === "1" && !isSampleMode()) setSampleMode(true);
    if (v === "0" && isSampleMode()) setSampleMode(false);
  }, []);
  return null;
}

// The banner shown on every screen while sample mode is on.
export function SampleBanner() {
  const [on, set] = useSampleMode();
  if (!on) return null;
  return (
    <div role="status" className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200 md:px-8">
      <span className="flex items-center gap-2">
        <FlaskConical className="h-4 w-4 shrink-0" />
        <span>
          <b className="font-semibold">Sample data — not live research.</b> Everything on screen is made up so the demo works without credentials.
        </span>
      </span>
      <button onClick={() => set(false)} className="shrink-0 rounded px-2 py-0.5 text-xs font-medium text-amber-100 hover:bg-amber-500/20">
        Turn off
      </button>
    </div>
  );
}
