"use client";
// Company input with autocomplete. Type a name ("Sales…") and pick a company, or type/paste a domain
// and press Enter. Each pick becomes a domain chip; the DOMAIN is what gets scored (max 10).
// Suggestions come from /api/companies/suggest (free third-party sources, never the ARIA backend or Clay).
import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { CornerDownLeft, LoaderCircle, X } from "lucide-react";
import { cn, isDomain, tidyDomain } from "@/lib/utils";
import { CompanyLogo } from "./company-logo";

type Suggestion = { name: string; domain: string; logoUrl?: string; via?: string };
type SuggestState = { q: string; available: boolean; results: Suggestion[] } | null;

const DEBOUNCE_MS = 300;

// Turn a typed name into a domain the user can still research (decagon -> decagon.com).
function useAsDomain(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const asIs = tidyDomain(trimmed);
  if (isDomain(asIs)) return asIs;
  const slug = trimmed.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "");
  return slug.length >= 2 ? `${slug}.com` : null;
}


export function DomainInput({ value, onChange, max = 10, disabled, initialQuery }: { value: string[]; onChange: (v: string[]) => void; max?: number; disabled?: boolean; initialQuery?: string | null }) {
  const [draft, setDraft] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggest, setSuggest] = useState<SuggestState>(null);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listId = useId();

  // Add one or more domains (split on spaces, commas, semicolons, new lines).
  function add(raw: string) {
    const parts = raw.split(/[\s,;]+/).map(tidyDomain).filter(Boolean);
    if (!parts.length) return;
    const next = [...value];
    const bad: string[] = [];
    let full = false;
    for (const p of parts) {
      if (!isDomain(p)) { bad.push(p); continue; }
      if (next.includes(p)) continue;
      if (next.length >= max) { full = true; break; }
      next.push(p);
    }
    setWarning(full ? `Up to ${max} domains per run.` : bad.length ? `Not a domain: ${bad.join(", ")}. Pick a company from the list, or type its website (e.g. acme.com).` : null);
    onChange(next);
  }

  function reset() {
    setDraft("");
    setOpen(false);
    setSuggest(null);
    setActive(-1);
    abortRef.current?.abort();
  }

  function pick(s: Suggestion) {
    add(s.domain);
    reset();
    inputRef.current?.focus();
  }

  // /accounts?company=Sales opens the box already searching (handy for demo links).
  useEffect(() => {
    if (!initialQuery) return;
    setDraft(initialQuery.slice(0, 80));
    setOpen(true);
    inputRef.current?.focus();
  }, [initialQuery]);

  // Debounced lookup; a newer keystroke cancels the older request.
  useEffect(() => {
    const q = draft.trim();
    if (q.length < 2 || /[,;]/.test(q)) {
      abortRef.current?.abort();
      setLoading(false);
      setSuggest(null);
      return;
    }
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      try {
        const res = await fetch(`/api/companies/suggest?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const data = (await res.json()) as { available?: boolean; results?: Suggestion[] };
        if (ctrl.signal.aborted) return;
        setSuggest({ q, available: data.available !== false && res.ok, results: Array.isArray(data.results) ? data.results : [] });
        setActive(-1);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setSuggest({ q, available: false, results: [] });
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  const results = suggest?.results.filter((s) => !value.includes(s.domain)) ?? [];
  const fallbackDomain = results.length || loading ? null : useAsDomain(draft);
  const fallback: Suggestion | null = fallbackDomain && suggest ? { name: `Use ${fallbackDomain}`, domain: fallbackDomain, via: "fallback" } : null;
  const options = fallback ? [...results, fallback] : results;
  const showList = open && draft.trim().length >= 2 && (loading || suggest !== null);
  const optionId = (i: number) => `${listId}-opt-${i}`;

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const text = draft.trim();
    if (e.key === "ArrowDown" && options.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === "ArrowUp" && options.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === "Escape") {
      if (showList) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === "Enter" && text) {
      e.preventDefault();
      // A highlighted suggestion wins; otherwise a typed domain, or "Use name.com" when nothing matched.
      if (showList && active >= 0 && options[active]) pick(options[active]);
      else if (fallback) pick(fallback);
      else {
        add(text);
        reset();
      }
    } else if ((e.key === "," || ((e.key === " " || e.key === "Tab") && isDomain(tidyDomain(text)))) && text) {
      // Comma always commits; space/Tab only when it already looks like a domain (so names can have spaces).
      e.preventDefault();
      add(text);
      reset();
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    // Pasting a list of domains adds them all; pasting a single name just searches.
    if (/[\s,;]/.test(text.trim()) || isDomain(tidyDomain(text))) {
      e.preventDefault();
      add(text);
      reset();
    }
  }

  return (
    <div className="relative">
      <div
        className="flex min-h-[44px] flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/70 bg-zinc-950/50 px-2 py-1.5 transition-colors duration-200 hover:border-zinc-700 focus-within:border-indigo-500/60 focus-within:ring-4 focus-within:ring-indigo-500/15"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((d) => (
          <span key={d} className="inline-flex animate-scale-in items-center gap-1.5 rounded-lg bg-zinc-800/70 py-0.5 pl-1 pr-1 font-mono text-xs text-zinc-100">
            <CompanyLogo domain={d} size={18} className="rounded-md" />
            {d}
            <button type="button" disabled={disabled} onClick={() => onChange(value.filter((x) => x !== d))} className="rounded p-0.5 text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-zinc-100" aria-label={`Remove ${d}`}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={draft}
          disabled={disabled || value.length >= max}
          onChange={(e) => {
            setDraft(e.target.value);
            setOpen(true);
            setWarning(null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => {
            setOpen(false);
            // Leaving the box with a finished domain keeps it; a half-typed name is left for later.
            if (draft.trim() && isDomain(tidyDomain(draft.trim()))) {
              add(draft);
              reset();
            }
          }}
          placeholder={value.length ? "Add another company…" : "Type a company name or domain, e.g. Salesforce or stripe.com"}
          className="min-w-[200px] flex-1 bg-transparent px-1 py-1 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          role="combobox"
          aria-label="Add companies by name or domain"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        {loading ? <LoaderCircle className="mr-1 h-4 w-4 animate-spin text-zinc-500" aria-hidden /> : null}
      </div>

      {showList ? (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl bg-zinc-900/95 shadow-2xl shadow-black/40 ring-1 ring-zinc-700/60 backdrop-blur-xl animate-scale-in">
          <ul id={listId} role="listbox" aria-label="Matching companies" className="max-h-80 overflow-y-auto p-1.5">
            {options.map((s, i) => (
              <li
                key={s.via === "fallback" ? `use-${s.domain}` : s.domain}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                // mousedown (not click) so the input doesn't blur first
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(s);
                }}
                onMouseEnter={() => setActive(i)}
                style={{ animationDelay: `${i * 25}ms` }}
                className={cn("flex animate-fade-up cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors duration-150", i === active ? "bg-zinc-800/70" : "hover:bg-zinc-800/40")}
              >
                <CompanyLogo domain={s.domain} name={s.name} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-zinc-100">{s.name}</span>
                  <span className="block truncate font-mono text-[11px] text-zinc-500">{s.domain}</span>
                </span>
                {s.via === "website" ? (
                  <span className="shrink-0 rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">Found by website</span>
                ) : null}
                {i === active ? <CornerDownLeft className="h-3.5 w-3.5 text-zinc-500" aria-hidden /> : null}
              </li>
            ))}
          </ul>
          {suggest && !suggest.available && !options.length ? (
            <p className="border-t border-zinc-800/50 px-4 py-3 text-xs text-zinc-400" role="status">
              Company suggestions are unavailable right now. Press Enter to research &ldquo;{draft.trim()}&rdquo; as a domain.
            </p>
          ) : null}
          {loading && !suggest ? <p className="px-4 py-3 text-xs text-zinc-500" role="status">Searching companies…</p> : null}
        </div>
      ) : null}

      <div className="mt-2 flex justify-between text-[11px]">
        <span className="text-amber-300">{warning}</span>
        <span className="text-zinc-500">{value.length}/{max} companies</span>
      </div>
    </div>
  );
}
