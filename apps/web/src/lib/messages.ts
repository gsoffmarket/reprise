// Read-side queries. Everything shown about a message is derived from its stored chain logs by
// timeline.ts; this module only selects them.
import type postgres from "postgres";
import type { StoredEvent } from "./timeline.ts";

type Sql = postgres.Sql;

type LogRow = {
  chain_id: string;
  block_number: string;
  block_time: Date;
  tx_hash: string;
  log_index: number;
  event_name: string;
  args: Record<string, unknown>;
};

function toEvent(row: LogRow): StoredEvent {
  return {
    chainId: row.chain_id,
    blockNumber: Number(row.block_number),
    blockTime: row.block_time,
    txHash: row.tx_hash,
    logIndex: row.log_index,
    eventName: row.event_name,
    args: row.args,
  };
}

/** Scope is one application's identity in the read model; queries never mix applications' events. */
export type Scope = { registry: string; sender: string; receiver: string; laneId: string };

/** MessageSummary is one row of the messages table. */
export type MessageSummary = {
  messageId: string;
  registry: string;
  guid: string;
  nonce: string;
  sentAt: Date;
  sourceTx: string;
  originalGas: number;
  lastStatus: number | null;
  checks: number;
  recoveryGas: number | null;
  failureReportedAt: Date | null;
  deliveredAt: Date | null;
  deliveredBy: "reprise" | "external" | null;
  // Seconds from the event that made the message deliverable (failure alert or the receiver's readiness
  // signal, whichever came later) to Reprise's delivery. Null unless Reprise delivered it.
  reactionSeconds: number | null;
};

/** listMessages returns enrolled messages, newest first, with enough state for tables and stats. Without
 * a scope it covers every application. */
export async function listMessages(sql: Sql, limit: number, scope?: Scope): Promise<MessageSummary[]> {
  const rows = await sql<
    {
      message_id: string;
      registry: string;
      guid: string;
      nonce: string;
      block_time: Date;
      tx_hash: string;
      original_gas: number;
      last_status: number | null;
      checks: number | null;
      recovery_gas: number | null;
      failed_at: Date | null;
      delivered_at: Date | null;
      delivered_tx: string | null;
      by_reprise: boolean | null;
      ready_at: Date | null;
    }[]
  >`
    SELECT e.message_id, app.registry, e.guid, e.nonce::text, e.block_time, e.tx_hash,
      (e.args->>'originalExecutionGas')::int AS original_gas,
      (SELECT (d.args->>'status')::int FROM chain_logs d
        WHERE d.message_id = e.message_id AND d.event_name = 'RecoveryDecision'
        ORDER BY d.block_time DESC, d.log_index DESC LIMIT 1) AS last_status,
      (SELECT max((a.args->>'checks')::int) FROM chain_logs a
        WHERE a.message_id = e.message_id AND a.event_name = 'AttemptResult') AS checks,
      (SELECT (x.args->>'executionGas')::int FROM chain_logs x
        WHERE x.message_id = e.message_id AND x.event_name = 'ExecutionAttempt' AND x.args->>'success' = 'true' LIMIT 1) AS recovery_gas,
      (SELECT min(f.block_time) FROM chain_logs f WHERE f.message_id = e.message_id AND f.event_name = 'LzReceiveAlert') AS failed_at,
      r.block_time AS delivered_at, r.tx_hash AS delivered_tx,
      EXISTS (SELECT 1 FROM chain_logs x WHERE x.event_name = 'ExecutionAttempt' AND x.tx_hash = r.tx_hash
        AND x.args->>'success' = 'true') AS by_reprise,
      (SELECT max(q.block_time) FROM chain_logs q WHERE q.event_name = 'RecoveryReady' AND q.address = app.receiver
        AND q.block_time BETWEEN e.block_time AND r.block_time) AS ready_at
    FROM chain_logs e
    JOIN LATERAL (
      SELECT a.registry, a.receiver FROM applications a WHERE a.sender = e.address AND a.lane_id = lower(e.args->>'laneId')
      ORDER BY a.registered_block DESC LIMIT 1
    ) app ON true
    -- Positive proof only: the application's own receipt, or a successful lzReceive by Reprise's executor.
    LEFT JOIN LATERAL (
      SELECT d.block_time, d.tx_hash FROM chain_logs d
      WHERE (d.event_name = 'DemoDelivered' AND d.guid = e.guid AND d.address = app.receiver)
        OR (d.event_name = 'ExecutionAttempt' AND d.message_id = e.message_id AND d.args->>'success' = 'true')
      ORDER BY d.block_time LIMIT 1
    ) r ON true
    WHERE e.event_name = 'PacketEnrolled'
      ${scope === undefined ? sql`` : sql`AND e.address = ${scope.sender} AND lower(e.args->>'laneId') = ${scope.laneId}`}
    ORDER BY e.block_time DESC
    LIMIT ${limit}`;
  return rows.map((row) => {
    const deliveredBy = row.delivered_tx === null ? null : row.by_reprise ? "reprise" : "external";
    const trigger = [row.failed_at, row.ready_at].filter((date): date is Date => date !== null).sort((a, b) => b.getTime() - a.getTime())[0];
    const reactionSeconds =
      deliveredBy === "reprise" && row.delivered_at !== null && trigger !== undefined
        ? Math.max(0, Math.round((row.delivered_at.getTime() - trigger.getTime()) / 1000))
        : null;
    return {
      messageId: row.message_id,
      registry: row.registry,
      guid: row.guid,
      nonce: row.nonce,
      sentAt: row.block_time,
      sourceTx: row.tx_hash,
      originalGas: row.original_gas,
      lastStatus: row.last_status,
      checks: row.checks ?? 0,
      recoveryGas: row.recovery_gas,
      failureReportedAt: row.failed_at,
      deliveredAt: row.delivered_at,
      deliveredBy,
      reactionSeconds,
    };
  });
}

/** Stats summarises recovery across one application's messages. Every figure is a count of chain events. */
export type Stats = {
  enrolled: number;
  recovered: number;
  external: number;
  open: number;
  duplicatePayouts: number;
  reactionSecondsMedian: number | null;
};

/** stats counts outcomes and checks the one property that must never fail: no message paid twice. */
export async function stats(sql: Sql, messages: MessageSummary[], scope: Scope): Promise<Stats> {
  const [duplicates] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM (
      SELECT guid FROM chain_logs WHERE event_name = 'DemoDelivered' AND address = ${scope.receiver} GROUP BY guid HAVING count(*) > 1
    ) repeated`;
  const reactions = messages.flatMap((message) => (message.reactionSeconds === null ? [] : [message.reactionSeconds])).sort((a, b) => a - b);
  return {
    enrolled: messages.length,
    recovered: messages.filter((message) => message.deliveredBy === "reprise").length,
    external: messages.filter((message) => message.deliveredBy === "external").length,
    open: messages.filter((message) => message.deliveredBy === null).length,
    duplicatePayouts: duplicates?.count ?? 0,
    reactionSecondsMedian: reactions.length === 0 ? null : (reactions[Math.floor((reactions.length - 1) / 2)] ?? null),
  };
}

/** recentEvents returns an application's latest stored events across all three chains. */
export async function recentEvents(sql: Sql, limit: number, scope: Scope): Promise<(StoredEvent & { messageId: string | null })[]> {
  const rows = await sql<(LogRow & { message_id: string | null })[]>`
    SELECT chain_id::text, block_number, block_time, tx_hash, log_index, event_name, args, message_id FROM chain_logs
    WHERE event_name IN ('PacketEnrolled', 'LzReceiveAlert', 'CallbackRequested', 'AttemptResult', 'ExecutionAttempt',
      'DemoDelivered', 'RecoveryReady', 'ReceiverPausedChanged', 'AppPaused', 'PolicyConfigured', 'CronChanged')
      AND (address IN (SELECT unnest(ARRAY[registry, executor, reactive, sender, receiver]) FROM applications WHERE registry = ${scope.registry})
        OR lower(args->>'receiver') = ${scope.receiver})
    ORDER BY block_time DESC, log_index DESC
    LIMIT ${limit}`;
  return rows.map((row) => ({ ...toEvent(row), messageId: row.message_id }));
}

/** policyEvent returns a registry's latest PolicyConfigured payload and when it was published. */
export async function policyEvent(sql: Sql, registry: string): Promise<{ encoded: string; version: string; blockTime: Date; txHash: string } | null> {
  const [row] = await sql<{ encoded: string; version: string; block_time: Date; tx_hash: string }[]>`
    SELECT args->>'encodedLaneAndPolicy' AS encoded, args->>'version' AS version, block_time, tx_hash
    FROM chain_logs WHERE event_name = 'PolicyConfigured' AND address = ${registry} ORDER BY block_time DESC LIMIT 1`;
  return row === undefined ? null : { encoded: row.encoded, version: row.version, blockTime: row.block_time, txHash: row.tx_hash };
}

/** messageEvents returns every stored event about one message, plus receiver pause and resume events
 * that happened while it was open. Returns null for an id that was never enrolled. */
export async function messageEvents(sql: Sql, messageId: string): Promise<StoredEvent[] | null> {
  const [enrollment] = await sql<{ guid: string; src_eid: string; sender: string; nonce: string; receiver: string }[]>`
    SELECT e.guid, e.src_eid, e.sender, e.nonce, a.receiver FROM chain_logs e
    JOIN applications a ON a.sender = e.address AND a.lane_id = lower(e.args->>'laneId')
    WHERE e.event_name = 'PacketEnrolled' AND e.message_id = ${messageId.toLowerCase()} LIMIT 1`;
  if (enrollment === undefined) return null;
  const rows = await sql<LogRow[]>`
    WITH own AS (
      SELECT * FROM chain_logs
      WHERE (message_id = ${messageId.toLowerCase()} OR guid = ${enrollment.guid}
        OR (src_eid = ${enrollment.src_eid} AND sender = ${enrollment.sender} AND nonce = ${enrollment.nonce}))
        AND (event_name <> 'DemoDelivered' OR address = ${enrollment.receiver})
        AND (args->>'receiver' IS NULL OR lower(args->>'receiver') = ${enrollment.receiver})
    ), span AS (SELECT min(block_time) AS opened, max(block_time) AS closed FROM own)
    SELECT chain_id::text, block_number, block_time, tx_hash, log_index, event_name, args FROM own
    UNION
    SELECT l.chain_id::text, l.block_number, l.block_time, l.tx_hash, l.log_index, l.event_name, l.args FROM chain_logs l, span
    WHERE l.event_name IN ('ReceiverPausedChanged', 'RecoveryReady') AND l.address = ${enrollment.receiver}
      AND l.block_time BETWEEN span.opened - interval '10 minutes' AND span.closed`;
  return rows.map(toEvent);
}
