"use client";
// Each chapter leads directly into one of the existing sales workflows.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Pause, Play } from "lucide-react";
import { ScoreFill } from "./score-fill";
import type { WatchEntry, WatchlistResponse } from "@/lib/types";

export function OpeningScene() {
  const scene = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const element = scene.current;
    if (!element || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(element); // Pause the flight while the rep is working below it.
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={scene} className="opening-scene" aria-labelledby="opening-title" data-playing={!paused && visible}>
      {/* A single folded plane moves through the sky above the drawn offices. */}
      <div className="opening-illustration" aria-hidden="true">
        <img className="office-skyline" src="/artwork/office-skyline.webp" width={1939} height={811} fetchPriority="high" alt="" />
        <div className="plane-flight"><span className="paper-plane" /></div>
      </div>
      <div className="scene-type">
        <h1 id="opening-title">Find your next<br />customer.</h1>
        <p>Find companies that fit, see what changed, and decide who to contact next.</p>
        <a className="story-action" href="#company-search">Find companies</a>
      </div>
      <button type="button" className="scene-play" onClick={() => setPaused(value => !value)}
        aria-label={paused ? "Play background motion" : "Pause background motion"}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </section>
  );
}

export function ResearchChapter({ sample }: { sample: boolean }) {
  return (
    <section className="product-chapter research-chapter" aria-labelledby="research-title">
      {/* The spot illustration and the research copy share one paper surface. */}
      <img className="research-illustration" src="/artwork/research-folder.webp" width={1448} height={1086} loading="lazy" decoding="async" alt="" />
      <div className="chapter-copy">
        <h2 id="research-title">See why an account is worth your time.</h2>
        <p>Inspect the fit score, buying signals, and sources behind each recommendation.</p>
        <div className="chapter-actions">
          <Link className="story-action" href="/accounts">Research an account</Link>
          {sample && <Link href="/accounts/atlas.example" prefetch={false} className="chapter-link">Open sample brief</Link>}
        </div>
      </div>
    </section>
  );
}

export function WatchChapter() {
  const preview = useRef<HTMLDivElement>(null);
  const [accounts, setAccounts] = useState<WatchEntry[] | null>(null);
  const [selected, setSelected] = useState(0);
  const account = accounts?.[selected];
  const snapshot = account?.last;

  useEffect(() => {
    const node = preview.current;
    if (!node) return;
    const controller = new AbortController();
    async function loadSamples() {
      try {
        // This exhibit always reads the labelled demo feed, independently of the user's workspace.
        const response = await fetch("/api/watchlist", { headers: { "x-aria-sample": "1" }, signal: controller.signal });
        if (!response.ok || response.headers.get("x-aria-sample") !== "true") throw new Error("Sample unavailable");
        const data: WatchlistResponse = await response.json();
        setAccounts(data.watchlist.filter(item => item.last?.score != null).slice(0, 3));
      } catch {
        if (!controller.signal.aborted) setAccounts([]); // Keep the watchlist link available on failure.
      }
    }
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer?.disconnect();
      void loadSamples();
    }, { rootMargin: "300px" }) : null;
    if (observer) observer.observe(node);
    else void loadSamples();
    return () => { observer?.disconnect(); controller.abort(); };
  }, []);

  return (
    <section className="product-chapter watch-chapter" aria-labelledby="watch-title">
      <div className="chapter-copy">
        <h2 id="watch-title">Know when the timing changes.</h2>
        <p>Follow your accounts and see which buying signals have changed since their last check.</p>
        <Link className="story-action" href="/today">Open watchlist</Link>
      </div>
      <div className="watch-preview" ref={preview}>
        <div className="preview-paper">
          <p className="preview-label">Sample watchlist</p>
          {snapshot && account ? <>
            <div className="preview-tabs" role="group" aria-label="Choose a sample account">
              {accounts?.map((item, index) => <button type="button" key={item.domain} aria-pressed={selected === index}
                onClick={() => setSelected(index)}>{item.last?.company?.replace(/\s*\(sample\)$/i, "") || item.domain}</button>)}
            </div>
            <div key={account.domain} className="preview-details" aria-live="polite">
              <p className="preview-score"><strong>{snapshot.score}</strong><span>/ 100 fit score</span></p>
              <p>{snapshot.verdict}</p>
              <dl className="preview-signals">
                {([["Funding", snapshot.strengths.funding], ["Hiring", snapshot.strengths.hiring_surge], ["News", snapshot.strengths.news_mentions]] as const).map(([name, strength]) => (
                  <div key={name}><dt>{name}</dt><dd><span className="preview-meter"><ScoreFill percent={strength / 3 * 100} /></span><span>{strength}/3</span></dd></div>
                ))}
              </dl>
            </div>
          </> : <p className="preview-empty" role="status">{accounts ? "No sample scores available." : "Loading sample accounts…"}</p>}
        </div>
      </div>
    </section>
  );
}
