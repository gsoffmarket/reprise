// What the indexer reads from each chain. Addresses come from the discovered applications; start blocks
// are the first deployment's, recorded in deployments/testnet/transactions.json.
import type { Abi, Address } from "viem";
import { demoReceiverAbi, demoSenderAbi, endpointAbi, executorAbi, reactiveAbi, registryAbi } from "@reprise/shared";
import type { Application } from "./discovery.ts";

/** Source is one contract whose logs are indexed. */
export type Source = { name: string; address: Address; abi: Abi; eventNames?: readonly string[] };

/** Chain is everything needed to index one network. */
export type Chain = {
  name: string;
  chainId: bigint;
  rpcUrl: string;
  startBlock: bigint;
  // Logs are indexed only this many blocks behind the head, so a reorg never reaches stored rows.
  confirmations: bigint;
  // Largest block range requested at once; halved automatically when a provider refuses it.
  rangeMax: bigint;
  // The fastest this chain produces blocks; used to find a block at or before a point in time.
  blockSecondsMin: number;
  sources: (applications: Application[]) => Source[];
};

export const baseSepolia = 84532n;
export const lasna = 5318007n;
const endpoint = "0x6EDCE65403992e310A62460808c4b910D972f10f";

/** destination is where every recovered message is delivered. */
export const destination = { chainId: baseSepolia, endpoint: endpoint as Address };

/** chains returns the indexed networks, with RPC URLs overridable from the environment. */
export function chains(env: NodeJS.ProcessEnv): Chain[] {
  return [
    {
      name: "Ethereum Sepolia",
      chainId: 11155111n,
      rpcUrl: env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com",
      startBlock: 12263839n,
      confirmations: 3n,
      rangeMax: 2_000n,
      blockSecondsMin: 12,
      sources: (applications) => unique(applications.map(({ sender }) => ({ name: "sender", address: sender as Address, abi: demoSenderAbi }))),
    },
    {
      name: "Base Sepolia",
      chainId: baseSepolia,
      rpcUrl: env.BASE_SEPOLIA_RPC_URL ?? "https://base-sepolia-rpc.publicnode.com",
      startBlock: 66951215n,
      confirmations: 10n,
      rangeMax: 2_000n,
      blockSecondsMin: 0.2,
      sources: (applications) =>
        unique([
          ...applications.flatMap((application) => [
            { name: "registry", address: application.registry as Address, abi: registryAbi },
            { name: "executor", address: application.executor as Address, abi: executorAbi },
            // Receivers are the operator's own code; events beyond the demo receiver's are ignored.
            { name: "receiver", address: application.receiver as Address, abi: demoReceiverAbi },
          ]),
          // The endpoint serves every LayerZero app; only these events are kept, and only for our receivers.
          { name: "endpoint", address: endpoint, abi: endpointAbi, eventNames: ["PacketVerified", "PacketDelivered", "LzReceiveAlert"] },
        ]),
    },
    {
      name: "Reactive Lasna",
      chainId: lasna,
      rpcUrl: env.LASNA_RPC_URL ?? "https://lasna-rpc.rnk.dev/",
      startBlock: 9864121n,
      // Lasna has deterministic finality.
      confirmations: 0n,
      rangeMax: 2_000n,
      blockSecondsMin: 1,
      sources: (applications) => unique(applications.map(({ reactive }) => ({ name: "reactive", address: reactive as Address, abi: reactiveAbi }))),
    },
  ];
}

function unique(sources: Source[]): Source[] {
  return [...new Map(sources.map((source) => [source.address.toLowerCase(), source])).values()];
}
