// Recorded live runs. Each file is committed evidence with explorer-checkable transaction hashes;
// add a new run here when one is recorded.
import conditionRecovery from "../../../../evidence/runs/2026-12-03-condition-recovery.json" with { type: "json" };
import executorRace from "../../../../evidence/runs/2026-12-03-executor-race.json" with { type: "json" };
import gasRecovery from "../../../../evidence/runs/2026-12-03-gas-recovery.json" with { type: "json" };

type Check = { outcome: string; reason?: string };

/** Run is the part of a run record every evidence file shares. */
export type Run = {
  slug: string;
  scenario: string;
  date: string;
  controlledConditions: string;
  operatorActions: { chainId: number; action: string; tx: string }[];
  originalFailure: { chainId: number; evidence: string; tx: string };
  messages: { nonce: number; messageId: string; checks: Check[]; note?: string }[];
  results: Record<string, unknown>;
};

/** RunCard adds the display headline written for each recorded run. */
export type RunCard = Run & { title: string; headline: string };

export const runs: RunCard[] = [
  {
    slug: "2026-12-03-condition-recovery",
    title: "Receiver paused, then resumed",
    headline: "Two messages failed on a paused receiver. Reprise waited without calling the endpoint and delivered both about 2 seconds after the app resumed.",
    ...conditionRecovery,
  },
  {
    slug: "2026-12-03-gas-recovery",
    title: "Sent with too little gas",
    headline: "The app sent 40,000 execution gas and LayerZero's delivery failed. Reprise re-executed the original packet with 150,000 gas four Base blocks later.",
    ...gasRecovery,
  },
  {
    slug: "2026-12-03-executor-race",
    title: "Another executor delivered first",
    headline: "Two messages were delivered by someone else before Reprise. It stood down on both and nothing was paid twice.",
    ...executorRace,
  },
];

const resultLabels: Record<string, string> = {
  deliveredOnce: "Delivered exactly once",
  newSourceSends: "New source messages sent",
  endpointCallsWhilePaused: "Endpoint calls while paused",
  resumeToDeliverySeconds: "Resume to delivery",
  cost: "Cost",
  gasChoice: "Gas chosen",
  failureToRecoveryBlocks: "Failure to recovery",
  repriseEndpointCalls: "Reprise delivery attempts",
};

/** resultText flattens a result value for display, without inventing units. */
export function resultText(value: unknown): string {
  if (typeof value === "object" && value !== null) {
    return Object.entries(value)
      .map(([key, inner]) => `${key === "executorReservesWei" ? "Executor reserves spent (wei)" : key === "reactiveReservesNote" ? "Reactive reserves" : key}: ${String(inner)}`)
      .join("; ");
  }
  return String(value);
}

/** resultLabel turns a camelCase key into a sentence-case label. */
export function resultLabel(key: string): string {
  const known = resultLabels[key];
  if (known !== undefined) return known;
  const words = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
