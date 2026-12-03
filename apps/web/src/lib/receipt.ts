// A recovery receipt: one message's chain evidence and a hash over exactly that evidence, so two people who
// download it at different times can compare hashes. Verifiable evidence, not a signed attestation.
import { createHash } from "node:crypto";
import type { Application } from "./applications.ts";
import { type StoredEvent, view } from "./timeline.ts";

// Keys are sorted at every level, so the same evidence always serialises to the same bytes.
function canonical(evidence: unknown): string {
  return JSON.stringify(evidence, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value,
  );
}

/** receipt describes a message's recovery. `contentHash` is the SHA-256 of `evidence` as sorted-key JSON;
 * wording and download time stay outside it. */
export function receipt(messageId: string, application: Application, events: StoredEvent[], now: Date) {
  const message = view(events);
  const { registry, executor, reactive, sender, receiver, laneId } = application;
  const evidence = canonical({
    messageId: messageId.toLowerCase(),
    application: { registry, executor, reactive, sender, receiver, laneId },
    protocolState: message.protocolState,
    delivery: message.delivery,
    events: message.timeline.map(({ chainId, blockTime, txHash, logIndex, eventName, args }) => ({ chainId, blockTime, txHash, logIndex, event: eventName, args })),
  });
  return {
    schemaVersion: 2,
    contentHash: createHash("sha256").update(evidence).digest("hex"),
    evidence: JSON.parse(evidence),
    summary: { cause: message.cause, decision: message.decision, action: message.action, checks: message.checks, attempts: message.attempts },
    generatedAt: now.toISOString(),
    limitations: "Derived from indexed public chain logs. Re-check any transaction on its chain's explorer.",
  };
}
