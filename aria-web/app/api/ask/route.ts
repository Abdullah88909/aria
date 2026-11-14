// POST /api/ask {question} -> aria-mule POST /api/v1/ask (the AI agent with tools).
import { ariaRequest, isSampleRequest, respond, sampleJson } from "@/lib/server/aria";
import { sampleAsk } from "@/lib/server/sample";
import { asObject, badRequest, readJson } from "@/lib/server/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Allow up to 5 minutes (Mule's own limit is about 300 s).
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = asObject(await readJson(req));
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question) return badRequest({ error: "INVALID_REQUEST", message: "Type a question first." });
  if (question.length > 2000) return badRequest({ error: "INVALID_REQUEST", message: "Questions can be at most 2000 characters." });
  if (isSampleRequest(req)) {
    const s = await sampleAsk(question);
    return sampleJson(s.body, s.status);
  }
  return respond(await ariaRequest("/api/v1/ask", "POST", { question }));
}
