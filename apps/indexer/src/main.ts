// Long-running, read-only indexer. It never signs or sends a transaction: it follows each chain from a
// durable cursor, decodes the contracts' logs and stores them, one block range per transaction.
import type postgres from "postgres";
import { type Log, createPublicClient, decodeEventLog, http } from "viem";
import { type Chain, baseSepolia, chains } from "./chains.ts";
import { type Database, connect } from "./database.ts";
import { applications, discover } from "./discovery.ts";
import { type Row, toRow } from "./rows.ts";

const POLL_INTERVAL_MS = 4_000;
const RPC_TIMEOUT_MS = 15_000;
const RANGE_MIN = 20n;

const sql = connect(process.env);
const networks = chains(process.env);
const ranges = new Map(networks.map((chain) => [chain.chainId, chain.rangeMax]));

function log(level: "info" | "error", msg: string, fields: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ level, msg, time: new Date().toISOString(), ...fields }, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
}

async function cursor(database: Database, chain: Chain): Promise<bigint> {
  const [row] = await database<{ next_block: string }[]>`SELECT next_block FROM chain_cursors WHERE chain_id = ${chain.chainId.toString()}`;
  return row === undefined ? chain.startBlock : BigInt(row.next_block);
}

/** step indexes one block range on one chain and returns whether it is caught up. */
async function step(chain: Chain): Promise<boolean> {
  const followed = await applications(sql);
  const sources = chain.sources(followed);
  // Nothing to read until discovery finds an application; an empty filter would match every log.
  if (followed.length === 0) return true;
  const client = createPublicClient({ transport: http(chain.rpcUrl, { timeout: RPC_TIMEOUT_MS, retryCount: 2 }) });
  const head = (await client.getBlockNumber()) - chain.confirmations;
  const from = await cursor(sql, chain);
  if (from > head) return true;
  const range = ranges.get(chain.chainId) ?? chain.rangeMax;
  const to = from + range - 1n < head ? from + range - 1n : head;

  let logs: Log[];
  try {
    logs = await client.getLogs({ address: sources.map((source) => source.address), fromBlock: from, toBlock: to });
  } catch (error) {
    // Providers cap ranges differently; shrink and retry on the next pass.
    if (range > RANGE_MIN) ranges.set(chain.chainId, range / 2n);
    throw error;
  }

  const rows: (Row & { block_time: Date })[] = [];
  const blockTimes = new Map<bigint, Date>();
  for (const entry of logs) {
    const source = sources.find((s) => s.address.toLowerCase() === entry.address.toLowerCase());
    if (source === undefined || entry.blockNumber === null || entry.transactionHash === null || entry.logIndex === null) continue;
    let decoded;
    try {
      decoded = decodeEventLog({ abi: source.abi, data: entry.data, topics: entry.topics });
    } catch {
      continue; // An event this ABI does not describe, e.g. from an inherited library.
    }
    if (decoded.eventName === undefined) continue;
    if (source.eventNames !== undefined && !source.eventNames.includes(decoded.eventName)) continue;
    const row = toRow({
      chainId: chain.chainId,
      blockNumber: entry.blockNumber,
      blockHash: entry.blockHash ?? "0x",
      txHash: entry.transactionHash,
      logIndex: entry.logIndex,
      address: entry.address,
      eventName: decoded.eventName,
      args: (decoded.args ?? {}) as Record<string, unknown>,
    }, followed);
    if (row === null) continue;
    if (!blockTimes.has(entry.blockNumber)) {
      const block = await client.getBlock({ blockNumber: entry.blockNumber });
      blockTimes.set(entry.blockNumber, new Date(Number(block.timestamp) * 1000));
    }
    rows.push({ ...row, block_time: blockTimes.get(entry.blockNumber) as Date });
  }

  await sql.begin(async (transaction) => {
    if (rows.length > 0) {
      const records = rows.map((row) => ({ ...row, args: transaction.json(row.args as postgres.JSONValue) }));
      await transaction`INSERT INTO chain_logs ${transaction(records)} ON CONFLICT DO NOTHING`;
    }
    await transaction`
      INSERT INTO chain_cursors (chain_id, next_block) VALUES (${chain.chainId.toString()}, ${(to + 1n).toString()})
      ON CONFLICT (chain_id) DO UPDATE SET next_block = EXCLUDED.next_block, updated_at = now()
      -- Discovery may have moved the cursor back meanwhile; its value wins and this range is read again.
      WHERE chain_cursors.next_block = ${from.toString()}`;
  });
  if (rows.length > 0) log("info", "indexed", { chain: chain.name, from, to, logs: rows.length });
  if (range < chain.rangeMax) ranges.set(chain.chainId, range * 2n > chain.rangeMax ? chain.rangeMax : range * 2n);
  return to === head;
}

async function follow(chain: Chain) {
  for (;;) {
    let caughtUp = false;
    try {
      caughtUp = await step(chain);
    } catch (error) {
      log("error", "index step failed", { chain: chain.name, error: error instanceof Error ? error.message.split("\n")[0] : String(error) });
    }
    if (caughtUp) await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

// Public RPC providers differ in whether they answer log queries without an address; this one does.
const discoveryRpcUrl = process.env.DISCOVERY_RPC_URL ?? "https://base-sepolia.gateway.tenderly.co";

async function followRegistrations() {
  const [latest] = await sql<{ block: string | null }[]>`SELECT max(registered_block)::text AS block FROM applications`;
  let next = BigInt(latest?.block ?? networks.find((chain) => chain.chainId === baseSepolia)?.startBlock ?? 0);
  for (;;) {
    let caughtUp = false;
    try {
      const scan = await discover(sql, networks, discoveryRpcUrl, next);
      ({ next, caughtUp } = scan);
      for (const application of scan.found) log("info", "application discovered", application);
    } catch (error) {
      log("error", "discovery step failed", { error: error instanceof Error ? error.message.split("\n")[0] : String(error) });
      caughtUp = true;
    }
    if (caughtUp) await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

log("info", "indexer starting", { chains: networks.map((chain) => chain.name) });
await Promise.all([followRegistrations(), ...networks.map(follow)]);
