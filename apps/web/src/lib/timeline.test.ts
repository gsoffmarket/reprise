import { readFileSync } from "node:fs";
import { recoveryStatuses } from "@reprise/shared";
import { describe, expect, test } from "vitest";
import { type StoredEvent, view } from "./timeline.ts";

// Real events indexed from the first live run (evidence/runs/2026-12-03-condition-recovery.json),
// message nonce 2: paused receiver, two waits, resume, delivery by Reprise.
const run: StoredEvent[] = JSON.parse(readFileSync(new URL("../../test/run-2026-12-03-nonce-2.json", import.meta.url), "utf8")).map(
  (event: StoredEvent & { blockTime: string }) => ({ ...event, blockTime: new Date(event.blockTime) }),
);

describe("view", () => {
  test("credits delivery to Reprise when its execution and the app receipt share a transaction", () => {
    const message = view(run);
    expect(message.protocolState).toBe("DELIVERED");
    expect(message.delivery?.actor).toBe("reprise");
    expect(message.delivery?.txHash).toBe("0xfab714d020047e241b4de3d9b4371c73ff449e46c5c21892a9b7e59e2e5ee4b2");
    expect(message.scheduler?.status).toBe("STOPPED_DELIVERED");
  });

  test("orders every check as request, destination result, observation, despite clock skew", () => {
    const { timeline } = view(run);
    const at = (name: string, requestId: unknown) => timeline.findIndex((entry) => entry.eventName === name && entry.args.requestId === requestId);
    const requests = timeline.filter((entry) => entry.eventName === "CallbackRequested").map((entry) => entry.args.requestId);
    expect(requests).toHaveLength(3);
    for (const id of requests) {
      expect(at("CallbackRequested", id), `request ${id} before its result`).toBeLessThan(at("AttemptResult", id));
      expect(at("AttemptResult", id), `result ${id} before it is observed`).toBeLessThan(at("ResultObserved", id));
    }
  });

  test("shows the resume before the check it triggered and the scheduler stopping last", () => {
    const titles = view(run).timeline.map((entry) => entry.title);
    expect(titles.indexOf("Receiver signalled it is ready")).toBeLessThan(titles.indexOf("Reactive requested check #3"));
    expect(titles.indexOf("Original message executed")).toBeLessThan(titles.indexOf("Scheduler stopped after delivery"));
    expect(titles.at(-1)).toBe("Scheduler stopped after delivery");
  });

  test("explains the waits that preceded delivery", () => {
    const message = view(run);
    expect(message.cause).toBe("LayerZero's delivery attempt failed: receiver paused.");
    expect(message.decision).toBe(
      "Waited while the receiver was paused, without attempting delivery, then retried when the receiver signalled it was ready.",
    );
    expect(message.action).toBe("Reprise re-executed the original packet. No new source transfer was initiated.");
    expect(message.timeline.filter((entry) => entry.title === "Waiting, no delivery attempt")).toHaveLength(1);
  });

  test("explains a review flag on a message another executor delivered", () => {
    const needsReview = recoveryStatuses.indexOf("NEEDS_REVIEW");
    const external = run
      .filter((event) => event.eventName !== "ExecutionAttempt")
      .map((event) => (event.eventName === "RecoveryDecision" ? { ...event, args: { ...event.args, status: needsReview } } : event));
    const message = view(external);
    expect(message.delivery?.actor).toBe("external");
    expect(message.scheduler?.label).toBe("Stopped, no action needed");
    expect(message.scheduler?.explanation).toContain("nothing left to review");
  });

  test("does not claim delivery from the endpoint event alone", () => {
    const withoutReceipt = run.filter((event) => event.eventName !== "DemoDelivered" && event.eventName !== "ExecutionAttempt");
    expect(view(withoutReceipt).delivery).toBeNull();
    expect(view(withoutReceipt).protocolState).toBe("FAILURE_REPORTED");
  });
});
