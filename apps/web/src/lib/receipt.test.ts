import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { receipt } from "./receipt.ts";
import type { StoredEvent } from "./timeline.ts";

const events: StoredEvent[] = JSON.parse(readFileSync(new URL("../../test/run-2026-12-03-nonce-2.json", import.meta.url), "utf8")).map(
  (event: StoredEvent & { blockTime: string }) => ({ ...event, blockTime: new Date(event.blockTime) }),
);
const application = { registry: "0x1", executor: "0x2", reactive: "0x3", sender: "0x4", receiver: "0x5", laneId: "0x6", registeredAt: new Date(0) };

test("the content hash depends on the evidence, not on when or in what order it was read", () => {
  const first = receipt("0xAB", application, events, new Date(0));
  const later = receipt("0xab", application, [...events].reverse(), new Date(1_000_000));
  expect(later.contentHash).toBe(first.contentHash);
  expect(receipt("0xab", application, events.slice(1), new Date(0)).contentHash).not.toBe(first.contentHash);
});

test("the published evidence hashes to the published hash", () => {
  const { evidence, contentHash } = receipt("0xab", application, events, new Date(0));
  expect(createHash("sha256").update(JSON.stringify(evidence)).digest("hex")).toBe(contentHash);
});
