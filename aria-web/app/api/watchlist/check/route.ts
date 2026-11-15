// POST /api/watchlist/check -> aria-mule POST /api/v1/watchlist/check (run the monitor now; the daily Mule Scheduler runs the same flow).
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sleep } from "@/lib/server/sample";
import { sampleAlerts, sampleWatch } from "@/lib/server/sample-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  if (isSampleRequest(req)) {
    await sleep(2500);
    // Give never-checked sample entries a snapshot, so the demo shows the list filling in.
    for (const w of sampleWatch) {
      if (!w.last) w.last = { company: `${w.domain} (sample)`, verdict: "Good fit, timing unknown", fit: "mid", timing: "unknown", score: 68, tier: "B", strengths: { funding: 0, hiring_surge: 0, news_mentions: 0 }, funding_as_of: null, checked_at: new Date().toISOString() };
    }
    return sampleJson({ checked: sampleWatch.slice(0, 5).map((w) => ({ domain: w.domain, verdict: w.last?.verdict ?? null, alerts: 0 })), alerts: [], watched: sampleWatch.length, sample_alerts: sampleAlerts.length });
  }
  return respond(await ariaRequest("/api/v1/watchlist/check", "POST"));
}
