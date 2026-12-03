// Recorded live runs. Each file is committed evidence with explorer-checkable transaction hashes;
// add a new run here when one is recorded.
import conditionRecovery from "../../../../evidence/runs/2026-12-03-condition-recovery.json" with { type: "json" };

export const runs = [{ slug: "2026-12-03-condition-recovery", ...conditionRecovery }];
export type Run = (typeof runs)[number];
