// The live deployment, read from the committed manifest, and its funding read straight from chain.
import { type Address, createPublicClient, formatEther, http, parseAbi } from "viem";
import manifest from "../../../../deployments/testnet/manifest.json" with { type: "json" };

export { manifest };

/** contracts lists the deployed contracts with the chain each lives on. */
export const contracts = [
  { label: "Source app (demo sender)", chainId: "11155111", address: manifest.demoSender },
  { label: "Reactive contract", chainId: "5318007", address: manifest.reactive },
  { label: "Recovery registry", chainId: "84532", address: manifest.registry },
  { label: "Recovery executor", chainId: "84532", address: manifest.executor },
  { label: "Receiver (demo app)", chainId: "84532", address: manifest.demoReceiver },
] as const;

const payable = parseAbi(["function reserves(address) view returns (uint256)", "function debt(address) view returns (uint256)"]);

type Ledger = { reserves: string; debt: string } | null;

async function ledger(rpcUrl: string, proxy: Address, account: Address): Promise<Ledger> {
  try {
    const client = createPublicClient({ transport: http(rpcUrl, { timeout: 5_000 }) });
    const [reserves, debt] = await Promise.all([
      client.readContract({ address: proxy, abi: payable, functionName: "reserves", args: [account] }),
      client.readContract({ address: proxy, abi: payable, functionName: "debt", args: [account] }),
    ]);
    return { reserves: formatEther(reserves), debt: formatEther(debt) };
  } catch {
    return null; // Shown as unavailable; never replaced with a guess.
  }
}

/** funding reads both Reactive ledgers: lREACT for the reactive contract, Base ETH for the executor. */
export async function funding() {
  const [reactive, executor] = await Promise.all([
    ledger(process.env.LASNA_RPC_URL ?? "https://lasna-rpc.rnk.dev/", "0x8888888888888888888888888888888888888888", manifest.reactive as Address),
    ledger(process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org", "0x476F44b11F5C942c58f4c8E3d0300E5710743585", manifest.executor as Address),
  ]);
  return { reactive, executor };
}
