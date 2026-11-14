// POST /api/icp/propose {description, level?, tweak?, previous?} -> an ICP proposal.
// Backend 0.7.0+: calls the real aria-mule POST /api/v1/icp/propose {businessDescription, level?}.
// Older backend (Mule answers 404 or 501): asks /api/v1/ask for JSON, then ARIA's template rules.
// Any OTHER error is shown as-is (no silent fallback).
import { DESC_MAX as MAX_DESC, DESC_MIN as MIN_DESC, icpToProposal, type Level, type ProposeResponse } from "@/lib/icp";
import { buildAiQuestion, parseAiProposal, sanitizeProposal, templateFromDescription } from "@/lib/propose";
import { ariaRequest, isSampleRequest, json, respond, sampleJson } from "@/lib/server/aria";
import { sleep } from "@/lib/server/sample";
import { asObject, badRequest, readJson } from "@/lib/server/validate";
import type { AskResponse, Icp } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const LEVELS: Level[] = ["broad", "balanced", "strict"];

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const tweak = typeof body?.tweak === "string" ? body.tweak.trim().slice(0, 300) : "";
  const previous = sanitizeProposal(body?.previous);
  const level = LEVELS.includes(body?.level as Level) ? (body!.level as Level) : undefined;

  // A plain-English tweak is sent as part of the description.
  const businessDescription = tweak ? `${description}\n\nAdjustment requested: ${tweak}` : description;
  if (description.length < MIN_DESC) return badRequest({ error: "INVALID_REQUEST", message: `Describe who you sell to in at least ${MIN_DESC} characters.` });
  if (businessDescription.length > MAX_DESC) return badRequest({ error: "INVALID_REQUEST", message: `Keep the description (plus any refinement) under ${MAX_DESC} characters.` });

  // Template rules (no AI), with a notice explaining why.
  const fallback = (notice: string): ProposeResponse => {
    const p = templateFromDescription(description, tweak || undefined, tweak ? previous : null);
    return { proposal: { ...p, source: "template", notice: [notice, p.notice].filter(Boolean).join(" ") }, ai: { used: false } };
  };

  if (isSampleRequest(req)) {
    await sleep(1500);
    return sampleJson(fallback("Sample mode: this proposal comes from ARIA's starter template, not the AI."));
  }

  // 1) The real endpoint (blank credentials -> NOT_CONFIGURED from ariaRequest).
  const r = await ariaRequest("/api/v1/icp/propose", "POST", level ? { businessDescription, level } : { businessDescription });
  if (r.ok) {
    const d = (asObject(r.data) ?? {}) as Record<string, unknown>;
    const draft = asObject(d.draft) as unknown as Icp | null;
    if (!draft || !Array.isArray(draft.criteria)) {
      return json({ error: "BAD_UPSTREAM_REPLY", message: "The ARIA backend answered without a draft profile.", correlation_id: r.correlationId, status: 502 }, 502);
    }
    const p = icpToProposal(draft, "ai");
    const reply: ProposeResponse = {
      proposal: { ...p, summary: p.summary || description.slice(0, 300), level: (LEVELS.includes(d.level as Level) ? d.level : level) as Level | undefined },
      ai: {
        used: true,
        via: "propose",
        model: typeof d.model === "string" ? d.model : null,
        correlation_id: typeof d.correlation_id === "string" ? d.correlation_id : r.correlationId,
        attempts: typeof d.attempts === "number" ? d.attempts : null,
        level: typeof d.level === "string" ? d.level : null,
        usage: (asObject(d.usage) as ProposeResponse["ai"]["usage"]) ?? null,
      },
    };
    return json(reply);
  }
  // Anything other than "endpoint doesn't exist" is a real error: show it.
  if (r.status !== 404 && r.status !== 501) return respond(r);

  // 2) Older backend: ask the agent for JSON, then template rules.
  const old = await ariaRequest("/api/v1/ask", "POST", { question: buildAiQuestion(description, previous, tweak) });
  if (!old.ok) return json(fallback(`This backend has no ICP-propose endpoint and the AI request failed (${old.error.error}), so ARIA used its built-in template rules.`));
  const data = (old.data ?? {}) as Partial<AskResponse>;
  const parsed = parseAiProposal(String(data.answer ?? ""));
  if (!parsed) return json(fallback("This backend has no ICP-propose endpoint and the AI's answer couldn't be read as a profile, so ARIA used its built-in template rules."));
  return json({
    proposal: { ...parsed, summary: parsed.summary || description.slice(0, 300) },
    ai: { used: true, via: "ask", model: data.model ?? null, correlation_id: data.correlation_id ?? null, tools_used: data.tools_used ?? [] },
  } satisfies ProposeResponse);
}
