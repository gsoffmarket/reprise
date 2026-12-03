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

export const runs: Run[] = [
  { slug: "2026-12-03-condition-recovery", ...conditionRecovery },
  { slug: "2026-12-03-gas-recovery", ...gasRecovery },
  { slug: "2026-12-03-executor-race", ...executorRace },
];

/** resultText flattens a result value for display, without inventing units. */
export function resultText(value: unknown): string {
  if (typeof value === "object" && value !== null) {
    return Object.entries(value)
      .map(([key, inner]) => `${key}: ${String(inner)}`)
      .join("; ");
  }
  return String(value);
}

/** resultLabel turns a camelCase key into a sentence-case label. */
export function resultLabel(key: string): string {
  const words = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
