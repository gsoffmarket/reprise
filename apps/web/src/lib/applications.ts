// Applications the indexer has discovered on chain.
import type postgres from "postgres";
import { manifest } from "./deployment.ts";
import type { Scope } from "./messages.ts";

/** Application is one operator's Reprise instance. Addresses are lowercase. */
export type Application = Scope & { executor: string; reactive: string; registeredAt: Date };

type Row = { registry: string; executor: string; reactive: string; sender: string; receiver: string; lane_id: string; registered_at: Date };

function toApplication(row: Row): Application {
  const { lane_id: laneId, registered_at: registeredAt, ...addresses } = row;
  return { ...addresses, laneId, registeredAt };
}

/** demoScope is the published demo deployment, the one every measured result on this site refers to. */
export const demoScope: Scope = {
  registry: manifest.registry.toLowerCase(),
  sender: manifest.demoSender.toLowerCase(),
  receiver: manifest.demoReceiver.toLowerCase(),
  laneId: manifest.laneId.toLowerCase(),
};

/** listApplications returns discovered applications, newest first. */
export async function listApplications(sql: postgres.Sql, limit: number): Promise<Application[]> {
  const rows = await sql<Row[]>`
    SELECT registry, executor, reactive, sender, receiver, lane_id, registered_at FROM applications ORDER BY registered_at DESC LIMIT ${limit}`;
  return rows.map(toApplication);
}

/** findApplication returns one application by its registry address. */
export async function findApplication(sql: postgres.Sql, registry: string): Promise<Application | null> {
  const [row] = await sql<Row[]>`
    SELECT registry, executor, reactive, sender, receiver, lane_id, registered_at FROM applications WHERE registry = ${registry.toLowerCase()}`;
  return row === undefined ? null : toApplication(row);
}
