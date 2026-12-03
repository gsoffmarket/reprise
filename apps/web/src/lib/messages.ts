// Read-side queries. Everything shown about a message is derived from its stored chain logs by
// timeline.ts; this module only selects them.
import type postgres from "postgres";
import type { StoredEvent } from "./timeline.ts";

type Sql = postgres.Sql;

type LogRow = {
  chain_id: string;
  block_time: Date;
  tx_hash: string;
  log_index: number;
  event_name: string;
  args: Record<string, unknown>;
};

function toEvent(row: LogRow): StoredEvent {
  return {
    chainId: row.chain_id,
    blockTime: row.block_time,
    txHash: row.tx_hash,
    logIndex: row.log_index,
    eventName: row.event_name,
    args: row.args,
  };
}

/** MessageSummary is one row of the messages table. */
export type MessageSummary = {
  messageId: string;
  guid: string;
  nonce: string;
  sentAt: Date;
  sourceTx: string;
  lastStatus: number | null;
  deliveredAt: Date | null;
  deliveredBy: "reprise" | "external" | null;
};

/** listMessages returns enrolled messages, newest first, with enough state for the table. */
export async function listMessages(sql: Sql, limit: number): Promise<MessageSummary[]> {
  const rows = await sql<
    {
      message_id: string;
      guid: string;
      nonce: string;
      block_time: Date;
      tx_hash: string;
      last_status: number | null;
      delivered_at: Date | null;
      delivered_tx: string | null;
      by_reprise: boolean | null;
    }[]
  >`
    SELECT e.message_id, e.guid, e.nonce::text, e.block_time, e.tx_hash,
      (SELECT (d.args->>'status')::int FROM chain_logs d
        WHERE d.message_id = e.message_id AND d.event_name = 'RecoveryDecision'
        ORDER BY d.block_time DESC, d.log_index DESC LIMIT 1) AS last_status,
      r.block_time AS delivered_at, r.tx_hash AS delivered_tx,
      EXISTS (SELECT 1 FROM chain_logs x WHERE x.event_name = 'ExecutionAttempt' AND x.tx_hash = r.tx_hash
        AND x.args->>'success' = 'true') AS by_reprise
    FROM chain_logs e
    LEFT JOIN chain_logs r ON r.event_name = 'DemoDelivered' AND r.guid = e.guid
    WHERE e.event_name = 'PacketEnrolled'
    ORDER BY e.block_time DESC
    LIMIT ${limit}`;
  return rows.map((row) => ({
    messageId: row.message_id,
    guid: row.guid,
    nonce: row.nonce,
    sentAt: row.block_time,
    sourceTx: row.tx_hash,
    lastStatus: row.last_status,
    deliveredAt: row.delivered_at,
    deliveredBy: row.delivered_tx === null ? null : row.by_reprise ? "reprise" : "external",
  }));
}

/** messageEvents returns every stored event about one message, plus receiver pause and resume events
 * that happened while it was open. Returns null for an id that was never enrolled. */
export async function messageEvents(sql: Sql, messageId: string): Promise<StoredEvent[] | null> {
  const [enrollment] = await sql<{ guid: string; src_eid: string; sender: string; nonce: string }[]>`
    SELECT guid, src_eid, sender, nonce FROM chain_logs
    WHERE event_name = 'PacketEnrolled' AND message_id = ${messageId.toLowerCase()} LIMIT 1`;
  if (enrollment === undefined) return null;
  const rows = await sql<LogRow[]>`
    WITH own AS (
      SELECT * FROM chain_logs
      WHERE message_id = ${messageId.toLowerCase()} OR guid = ${enrollment.guid}
        OR (src_eid = ${enrollment.src_eid} AND sender = ${enrollment.sender} AND nonce = ${enrollment.nonce})
    ), span AS (SELECT min(block_time) AS opened, max(block_time) AS closed FROM own)
    SELECT chain_id::text, block_time, tx_hash, log_index, event_name, args FROM own
    UNION
    SELECT l.chain_id::text, l.block_time, l.tx_hash, l.log_index, l.event_name, l.args FROM chain_logs l, span
    WHERE l.event_name IN ('ReceiverPausedChanged', 'RecoveryReady') AND l.block_time BETWEEN span.opened - interval '10 minutes' AND span.closed`;
  return rows.map(toEvent);
}
