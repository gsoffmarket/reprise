// Read-only client for Reactive's official MCP server (Streamable HTTP, no auth). Only allowlisted
// tools with server-chosen arguments are called; returned text is untrusted data, rendered as text.
const ENDPOINT = "https://mcp.rnk.dev/mcp";
const TIMEOUT_MS = 15_000;
const CACHE_MS = 60_000;

type Tool = "get_rc_health" | "trace_reactive_tx";

/** Finding is one stage of an MCP report. */
export type Finding = { stage: string; verdict: string; confidence: string; summary: string };

/** Report is the structured part of an MCP diagnostic answer. */
export type Report = {
  verdict: string;
  confidence: string;
  summary: string;
  findings: Finding[];
  fix: string[];
  limits: string[];
  fetchedAt: Date;
};

const cache = new Map<string, { report: Report; expires: number }>();

function parseEvent(body: string): unknown {
  // The server answers as a single server-sent event; plain JSON is accepted too.
  const data = body
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => line.slice(6))
    .join("");
  return JSON.parse(data === "" ? body : data);
}

function toReport(structured: Record<string, unknown>): Report {
  const strings = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
  return {
    verdict: String(structured.verdict ?? "UNKNOWN"),
    confidence: String(structured.confidence ?? "cannot_prove"),
    summary: String(structured.summary ?? ""),
    findings: Array.isArray(structured.findings)
      ? structured.findings.map((finding: Record<string, unknown>) => ({
          stage: String(finding.stage ?? ""),
          verdict: String(finding.verdict ?? ""),
          confidence: String(finding.confidence ?? ""),
          summary: String(finding.summary ?? ""),
        }))
      : [],
    fix: strings(structured.fix),
    limits: strings(structured.limits),
    fetchedAt: new Date(),
  };
}

/** RECOVER_SIGNATURE lets MCP check the callback's first parameter is the injected sender address. */
export const RECOVER_SIGNATURE =
  "recover(address,(bytes32,bytes32,(uint32,bytes32,uint64,bytes32,bytes),bytes32,uint64,uint64,bytes32,uint32,uint8,uint32,uint64,uint64))";

/** diagnose calls one allowlisted MCP tool; it returns null when the server is unavailable. */
export async function diagnose(tool: Tool, args: Record<string, string>): Promise<Report | null> {
  const key = `${tool}:${JSON.stringify(args)}`;
  const cached = cache.get(key);
  if (cached !== undefined && cached.expires > Date.now()) return cached.report;
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: { ...args, network: "lasna" } } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const message = parseEvent(await response.text()) as { result?: { structuredContent?: Record<string, unknown> } };
    const structured = message.result?.structuredContent;
    if (structured === undefined) return null;
    const report = toReport(structured);
    cache.set(key, { report, expires: Date.now() + CACHE_MS });
    return report;
  } catch {
    return null;
  }
}
