// What the indexer reads from each chain. Addresses come from the deployment manifest; start blocks are
// the deployment blocks recorded in deployments/testnet/transactions.json.
import type { Abi, Address } from "viem";
import { demoReceiverAbi, demoSenderAbi, endpointAbi, executorAbi, reactiveAbi, registryAbi } from "@reprise/shared";
import manifest from "../../../deployments/testnet/manifest.json" with { type: "json" };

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
  sources: Source[];
};

const endpoint = "0x6EDCE65403992e310A62460808c4b910D972f10f";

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
      sources: [{ name: "demoSender", address: manifest.demoSender as Address, abi: demoSenderAbi }],
    },
    {
      name: "Base Sepolia",
      chainId: 84532n,
      rpcUrl: env.BASE_SEPOLIA_RPC_URL ?? "https://base-sepolia-rpc.publicnode.com",
      startBlock: 66951215n,
      confirmations: 10n,
      rangeMax: 2_000n,
      sources: [
        { name: "registry", address: manifest.registry as Address, abi: registryAbi },
        { name: "executor", address: manifest.executor as Address, abi: executorAbi },
        { name: "demoReceiver", address: manifest.demoReceiver as Address, abi: demoReceiverAbi },
        {
          name: "endpoint",
          address: endpoint,
          abi: endpointAbi,
          // The endpoint serves every LayerZero app; only these events are kept, and only for our receiver.
          eventNames: ["PacketVerified", "PacketDelivered", "LzReceiveAlert"],
        },
      ],
    },
    {
      name: "Reactive Lasna",
      chainId: 5318007n,
      rpcUrl: env.LASNA_RPC_URL ?? "https://lasna-rpc.rnk.dev/",
      startBlock: 9864121n,
      // Lasna has deterministic finality.
      confirmations: 0n,
      rangeMax: 2_000n,
      sources: [{ name: "reactive", address: manifest.reactive as Address, abi: reactiveAbi }],
    },
  ];
}

/** receiver is the demo application's LayerZero receiver; endpoint events for other apps are dropped. */
export const receiver = (manifest.demoReceiver as string).toLowerCase();
export const destination = { chainId: 84532n, endpoint: endpoint as Address, receiver: manifest.demoReceiver as Address };
