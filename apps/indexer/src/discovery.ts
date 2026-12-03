// Finds applications on chain. Anyone can deploy a Reprise instance without telling us, so the registry's
// first policy event is the registration. Deploying a look-alike is just as easy, so an instance counts
// only if its three contracts run the same code as the published deployment and point at each other.
import { type Address, type Hex, type PublicClient, createPublicClient, encodeEventTopics, fallback, getAddress, http, parseAbi, toHex } from "viem";
import { decodePolicy, reactiveAbi, registryAbi } from "@reprise/shared";
import manifest from "../../../deployments/testnet/manifest.json" with { type: "json" };
import { type Chain, baseSepolia, lasna } from "./chains.ts";
import type { Database } from "./database.ts";

/** Application is one discovered instance. Addresses are lowercase. */
export type Application = {
  registry: string;
  executor: string;
  reactive: string;
  sender: string;
  receiver: string;
  lane_id: string;
};

// The log filter sends one address list per request, so the number of followed applications is bounded.
const APPLICATIONS_MAX = 200;
const RANGE = 1_800n;
// An instance's other contracts are set up shortly before and after its registration.
const BACKFILL_SECONDS = 3_600;

const registered = { eventName: "PolicyConfigured", args: { version: 1n } } as const;

/** applications returns every discovered instance, oldest first. */
export function applications(sql: Database): Promise<Application[]> {
  return sql<Application[]>`
    SELECT registry, executor, reactive, sender, receiver, lane_id FROM applications ORDER BY registered_block LIMIT ${APPLICATIONS_MAX}`;
}

/** sameCode compares runtime code after blanking the addresses each deployment was constructed with. */
export function sameCode(one: { code: Hex; addresses: string[] }, other: { code: Hex; addresses: string[] }): boolean {
  const blank = ({ code, addresses }: { code: Hex; addresses: string[] }) =>
    addresses.reduce((text, address) => text.replaceAll(address.slice(2).toLowerCase(), "_".repeat(40)), code.toLowerCase());
  return one.code !== "0x" && blank(one) === blank(other);
}

const executorViews = parseAbi(["function registry() view returns (address)", "function _CALLBACK_SENDER() view returns (address)"]);

async function code(client: PublicClient, address: string): Promise<Hex> {
  return (await client.getCode({ address: address as Address })) ?? "0x";
}

/** verify returns the instance behind a registry, or null when any part is not genuine Reprise code. */
async function verify(base: PublicClient, reactiveClient: PublicClient, registry: Address, laneId: Hex, encoded: Hex): Promise<Application | null> {
  const { lane } = decodePolicy(encoded);
  const genuineRegistry = sameCode(
    { code: await code(base, registry), addresses: [lane.receiver] },
    { code: await code(base, manifest.registry), addresses: [manifest.demoReceiver] },
  );
  if (!genuineRegistry) return null;

  const executor = await base.readContract({ address: registry, abi: registryAbi, functionName: "executor" });
  if (BigInt(executor) === 0n) return null;
  const reactive = await base.readContract({ address: executor, abi: executorViews, functionName: "_CALLBACK_SENDER" });
  const genuineExecutor = sameCode(
    { code: await code(base, executor), addresses: [reactive, registry, lane.receiver] },
    { code: await code(base, manifest.executor), addresses: [manifest.reactive, manifest.registry, manifest.demoReceiver] },
  );
  if (!genuineExecutor) return null;

  if ((await code(reactiveClient, reactive)) !== (await code(reactiveClient, manifest.reactive))) return null;
  const route = await reactiveClient.readContract({ address: reactive, abi: reactiveAbi, functionName: "route" });
  if (getAddress(route[5]) !== getAddress(registry) || route[7] !== laneId) return null;

  return {
    registry: registry.toLowerCase(),
    executor: executor.toLowerCase(),
    reactive: reactive.toLowerCase(),
    sender: lane.noticeEmitter.toLowerCase(),
    receiver: lane.receiver.toLowerCase(),
    lane_id: laneId.toLowerCase(),
  };
}

/** discover scans one range for new registries and returns the next block to scan from. */
export async function discover(sql: Database, chains: Chain[], rpcUrl: string, from: bigint): Promise<{ next: bigint; caughtUp: boolean; found: Application[] }> {
  const timeout = 15_000;
  // Few public providers answer log queries without an address. Base's own RPC does, for ranges up to 200
  // blocks, which covers a scan that is keeping up.
  const scan = createPublicClient({ transport: fallback([http(rpcUrl, { timeout }), http("https://sepolia.base.org", { timeout })]) });
  const base = createPublicClient({ transport: http(chains.find((chain) => chain.chainId === baseSepolia)?.rpcUrl, { timeout }) });
  const reactiveClient = createPublicClient({ transport: http(chains.find((chain) => chain.chainId === lasna)?.rpcUrl, { timeout }) });

  const head = (await scan.getBlockNumber()) - 10n;
  if (from > head) return { next: from, caughtUp: true, found: [] };
  const to = from + RANGE < head ? from + RANGE : head;
  // viem's typed getLogs always decodes; the raw topics are enough and keep the filter address-free.
  const [signature, , version] = encodeEventTopics({ abi: registryAbi, ...registered });
  const logs = await scan.request({
    method: "eth_getLogs",
    params: [{ fromBlock: toHex(from), toBlock: toHex(to), topics: [signature as Hex, null, version as Hex] }],
  });

  const found: Application[] = [];
  for (const log of logs) {
    const laneId = log.topics[1];
    if (laneId === undefined || log.blockNumber === null) continue;
    const encoded = payload(log.data);
    if (encoded === null) continue;
    const application = await verify(base, reactiveClient, getAddress(log.address), laneId, encoded);
    if (application === null) continue;
    const block = await base.getBlock({ blockNumber: BigInt(log.blockNumber) });
    const starts = await Promise.all(chains.map(async (chain) => ({ chain, block: await blockBefore(chain, Number(block.timestamp) - BACKFILL_SECONDS) })));
    const isNew = await sql.begin(async (transaction) => {
      const inserted = await transaction`
        INSERT INTO applications ${transaction({ ...application, registered_block: BigInt(log.blockNumber as Hex).toString(), registered_at: new Date(Number(block.timestamp) * 1000) })}
        ON CONFLICT DO NOTHING RETURNING registry`;
      if (inserted.length === 0) return false;
      // Storing a log twice is a no-op, so the new application's history is read by moving the cursors back.
      for (const start of starts) {
        await transaction`UPDATE chain_cursors SET next_block = LEAST(next_block, ${start.block.toString()}) WHERE chain_id = ${start.chain.chainId.toString()}`;
      }
      return true;
    });
    if (isNew) found.push(application);
  }
  return { next: to + 1n, caughtUp: to === head, found };
}

/** payload extracts the event's single `bytes` argument, or null when the data is not shaped that way. */
function payload(data: Hex): Hex | null {
  const bytes = data.slice(2);
  const length = Number.parseInt(bytes.slice(64, 128), 16) * 2;
  return Number.isSafeInteger(length) && bytes.length >= 128 + length ? `0x${bytes.slice(128, 128 + length)}` : null;
}

// A block at or before the timestamp: dividing by the chain's fastest block time can only overshoot back.
async function blockBefore(chain: Chain, timestamp: number): Promise<bigint> {
  const head = await createPublicClient({ transport: http(chain.rpcUrl, { timeout: 15_000 }) }).getBlock();
  const blocks = BigInt(Math.ceil(Math.max(0, Number(head.timestamp) - timestamp) / chain.blockSecondsMin));
  const block = head.number - blocks;
  return block > chain.startBlock ? block : chain.startBlock;
}
