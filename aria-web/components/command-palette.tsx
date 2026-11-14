"use client";
// Cmd+K / Ctrl+K quick switcher (hand-rolled, no extra package): jump to a screen or run a quick action.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Compass, CornerDownLeft, FlaskConical, Info, MessageSquare, Moon, Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { isSampleMode, setSampleMode } from "@/lib/client";
import { applyTheme } from "./theme";

type Item = { id: string; label: string; hint: string; icon: typeof Compass; run: () => void };

export const OPEN_PALETTE_EVENT = "aria-open-palette";

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const items: Item[] = useMemo(
    () => [
      { id: "find", label: "Find companies", hint: "Go to", icon: Compass, run: () => router.push("/") },
      { id: "research", label: "Research a company", hint: "Go to", icon: Building2, run: () => router.push("/accounts") },
      { id: "chat", label: "AI chat", hint: "Go to", icon: MessageSquare, run: () => router.push("/chat") },
      { id: "setup", label: "Setup / ICP", hint: "Go to", icon: SlidersHorizontal, run: () => router.push("/setup") },
      { id: "about", label: "How ARIA works", hint: "Go to", icon: Info, run: () => router.push("/about") },
      {
        id: "theme",
        label: "Toggle light / dark theme",
        hint: "Action",
        icon: Moon,
        run: () => applyTheme(document.documentElement.classList.contains("dark") ? "light" : "dark"),
      },
      { id: "sample", label: "Toggle sample data mode", hint: "Action", icon: FlaskConical, run: () => setSampleMode(!isSampleMode()) },
    ],
    [router],
  );
  const shown = items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase()));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQ("");
      setActive(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  if (!open) return null;
  const choose = (i: Item | undefined) => {
    if (!i) return;
    setOpen(false);
    i.run();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-zinc-950/60 px-4 pt-[15vh] backdrop-blur-sm animate-fade-in" onMouseDown={() => setOpen(false)}>
      <div
        role="dialog"
        aria-label="Quick switcher"
        className="glass w-full max-w-lg overflow-hidden rounded-2xl shadow-2xl shadow-black/40 ring-1 ring-zinc-700/50 animate-scale-in"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-zinc-800/60 px-4">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, shown.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") choose(shown[active]);
            }}
            placeholder="Jump to a screen or run an action…"
            className="h-12 w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="rounded-md bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">esc</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto p-2">
          {shown.length ? (
            shown.map((i, idx) => (
              <li key={i.id}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => choose(i)}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors duration-150", idx === active ? "bg-zinc-800/70 text-zinc-50" : "text-zinc-300")}
                >
                  <i.icon className={cn("h-4 w-4", idx === active ? "text-indigo-300" : "text-zinc-500")} />
                  <span className="flex-1">{i.label}</span>
                  <span className="text-[11px] text-zinc-500">{i.hint}</span>
                  {idx === active ? <CornerDownLeft className="h-3.5 w-3.5 text-zinc-500" /> : null}
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-6 text-center text-sm text-zinc-500">Nothing matches &ldquo;{q}&rdquo;.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
