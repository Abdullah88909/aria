// GET /api/agents/gate-test: proves, live, that ARIA's MCP server is governed by API Manager.
// Three MCP handshakes against aria-mule /mcp: no credentials, a wrong secret, and the real client app.
// Only statuses, short messages and tool names come back: never a credential.
import { isSampleRequest, json, readConfig, sampleJson } from "@/lib/server/aria";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Attempt = { label: string; status: number; outcome: "refused" | "approved" | "error"; message: string };

const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "aria-web-gate-test", version: "1" } } };

// Read an MCP reply: plain JSON, or the first "data:" line of an event stream (the stream may stay open, so stop there).
async function readReply(res: Response): Promise<unknown> {
  const type = res.headers.get("content-type") || "";
  if (!type.includes("event-stream") || !res.body) {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return text.slice(0, 200);
    }
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (let i = 0; i < 50; i++) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const line = buf.split("\n").find((l) => l.startsWith("data:"));
      if (line) return JSON.parse(line.slice(5));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return null;
}

async function mcp(url: string, body: unknown, headers: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${url}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    const sessionId = res.headers.get("mcp-session-id");
    const data = await readReply(res);
    return { status: res.status, sessionId, data };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: Request) {
  if (isSampleRequest(req)) {
    return sampleJson({
      endpoint: "https://aria-mule.example.cloudhub.io/mcp (sample)",
      attempts: [
        { label: "Agent with no credentials", status: 401, outcome: "refused", message: "client_id and client_secret headers are required (API Manager client app)." },
        { label: "Agent with a wrong secret", status: 401, outcome: "refused", message: "Invalid client credentials (refused by API Manager)." },
        { label: "Approved client app (aria-web)", status: 200, outcome: "approved", message: "Session approved by API Manager." },
      ],
      tools: ["account_brief", "icp_score", "buying_signals", "discover_companies", "draft_outreach", "list_icp_profiles"],
    });
  }
  const cfg = readConfig();
  if (!cfg.configured) return json({ error: "NOT_CONFIGURED", message: "Set ARIA_URL, ARIA_CLIENT_ID and ARIA_CLIENT_SECRET in .env.local." }, 503);
  const attempts: Attempt[] = [];
  const run = async (label: string, headers: Record<string, string>) => {
    try {
      const r = await mcp(cfg.url, INIT, headers);
      const msg = typeof r.data === "string" ? r.data : r.status === 200 ? "Session approved by API Manager." : JSON.stringify(r.data ?? "").slice(0, 160);
      attempts.push({ label, status: r.status, outcome: r.status === 200 && r.sessionId ? "approved" : r.status >= 400 && r.status < 500 ? "refused" : "error", message: msg });
      return r;
    } catch {
      attempts.push({ label, status: 0, outcome: "error", message: "Could not reach the MCP endpoint." });
      return null;
    }
  };
  await run("Agent with no credentials", {});
  await run("Agent with a wrong secret", { client_id: cfg.id, client_secret: "wrong-secret-for-gate-test" });
  const ok = await run("Approved client app (aria-web)", { client_id: cfg.id, client_secret: cfg.secret });
  let tools: string[] = [];
  if (ok?.sessionId) {
    const s = { client_id: cfg.id, client_secret: cfg.secret, "Mcp-Session-Id": ok.sessionId, "MCP-Protocol-Version": "2025-06-18" };
    await mcp(cfg.url, { jsonrpc: "2.0", method: "notifications/initialized" }, s).catch(() => null);
    const list = await mcp(cfg.url, { jsonrpc: "2.0", id: 2, method: "tools/list" }, s).catch(() => null);
    const t = (list?.data as { result?: { tools?: { name: string }[] } } | null)?.result?.tools ?? [];
    tools = t.map((x) => x.name);
  }
  return json({ endpoint: `${cfg.url}/mcp`, attempts, tools });
}
