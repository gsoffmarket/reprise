// Indexer freshness: how far each chain's stored cursor is behind that chain's head, read live.
import { createPublicClient, http } from "viem";
import type postgres from "postgres";

const rpcs: Record<string, { name: string; url: string; blockSeconds: number }> = {
  "11155111": { name: "Ethereum Sepolia", url: process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com", blockSeconds: 12 },
  "84532": { name: "Base Sepolia", url: process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org", blockSeconds: 0.2 },
  "5318007": { name: "Reactive Lasna", url: process.env.LASNA_RPC_URL ?? "https://lasna-rpc.rnk.dev/", blockSeconds: 1.07 },
};

/** ChainHealth is one chain's indexing lag; null fields mean the value could not be read. */
export type ChainHealth = { chainId: string; name: string; behindBlocks: number | null; behindSeconds: number | null; updatedAt: Date | null };

/** chainHealth compares stored cursors with live chain heads. */
export async function chainHealth(sql: postgres.Sql): Promise<ChainHealth[]> {
  const cursors = await sql<{ chain_id: string; next_block: string; updated_at: Date }[]>`SELECT chain_id::text, next_block::text, updated_at FROM chain_cursors`;
  return Promise.all(
    Object.entries(rpcs).map(async ([chainId, rpc]) => {
      const cursor = cursors.find((row) => row.chain_id === chainId);
      let head: bigint | null = null;
      try {
        head = await createPublicClient({ transport: http(rpc.url, { timeout: 5_000 }) }).getBlockNumber();
      } catch {
        head = null;
      }
      const behind = cursor === undefined || head === null ? null : Math.max(0, Number(head - BigInt(cursor.next_block)) + 1);
      return {
        chainId,
        name: rpc.name,
        behindBlocks: behind,
        behindSeconds: behind === null ? null : Math.round(behind * rpc.blockSeconds),
        updatedAt: cursor?.updated_at ?? null,
      };
    }),
  );
}
