import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { manifest } from "@/lib/deployment";
import { messageEvents } from "@/lib/messages";
import { view } from "@/lib/timeline";

const messageIdPattern = /^0x[0-9a-fA-F]{64}$/;

function problem(status: number, code: string, detail: string) {
  return Response.json({ type: "about:blank", title: code, status, code, detail }, { status, headers: { "content-type": "application/problem+json" } });
}

/** GET returns a recovery receipt: the message's chain evidence with a SHA-256 content hash over a
 * canonical (sorted-key) JSON body. It is verifiable evidence, not a signed attestation. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!messageIdPattern.test(id)) return problem(400, "invalid_message_id", "A message id is 0x followed by 64 hex characters.");
  const events = await messageEvents(db(), id);
  if (events === null) return problem(404, "message_not_found", "No enrolled message has this id.");
  const message = view(events);
  const body = {
    schemaVersion: 1,
    messageId: id.toLowerCase(),
    deployment: manifest,
    protocolState: message.protocolState,
    delivery: message.delivery,
    summary: { cause: message.cause, decision: message.decision, action: message.action, checks: message.checks, attempts: message.attempts },
    events: message.timeline.map((entry) => ({
      chainId: entry.chainId,
      blockTime: entry.blockTime.toISOString(),
      txHash: entry.txHash,
      logIndex: entry.logIndex,
      event: entry.eventName,
      args: entry.args,
    })),
    generatedAt: new Date().toISOString(),
    limitations: "Derived from indexed public chain logs. Re-check any transaction on its chain's explorer.",
  };
  const canonical = JSON.stringify(body, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value,
  );
  const contentHash = createHash("sha256").update(canonical).digest("hex");
  return new Response(JSON.stringify({ ...JSON.parse(canonical), contentHash }, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="reprise-receipt-${id.slice(0, 10)}.json"`,
    },
  });
}
