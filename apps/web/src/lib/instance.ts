// Live state of one instance, read from the chains rather than the index: what the contracts say now.
import { type Address, createPublicClient, encodeFunctionData, http, parseAbi, parseEther, zeroHash } from "viem";
import { baseSepolia, sepolia } from "viem/chains";
import { type DecodedPolicy, demoReceiverAbi, demoSenderAbi, reactiveAbi, registryAbi } from "@reprise/shared";
import type { Application } from "./applications.ts";
import { type Transaction, callbackProxy, lasna, networks, reactiveSystem } from "./networks.ts";

const payable = parseAbi(["function reserves(address) view returns (uint256)"]);

function client(chainId: number) {
  return createPublicClient({ transport: http(networks.find(({ chain }) => chain.id === chainId)?.rpcUrl, { timeout: 8_000 }) });
}

/** Instance is an application's live on-chain state. */
export type Instance = {
  admin: Address;
  paused: boolean;
  laneEnabled: boolean;
  policyVersion: bigint;
  mirroredVersion: bigint;
  connected: boolean;
  cronEnabled: boolean;
  reactiveReserves: bigint;
  executorReserves: bigint;
};

/** readInstance returns the instance's state, or null when a chain cannot be read. */
export async function readInstance(application: Application): Promise<Instance | null> {
  const registry = { address: application.registry as Address, abi: registryAbi } as const;
  const reactive = { address: application.reactive as Address, abi: reactiveAbi } as const;
  const base = client(baseSepolia.id);
  const scheduler = client(lasna.id);
  try {
    const [admin, paused, lane, mirrored, executor, cronEnabled, reactiveReserves, executorReserves] = await Promise.all([
      base.readContract({ ...registry, functionName: "defaultAdmin" }),
      base.readContract({ ...registry, functionName: "appPaused" }),
      base.readContract({ ...registry, functionName: "lane", args: [application.laneId as `0x${string}`] }),
      scheduler.readContract({ ...reactive, functionName: "policy" }),
      scheduler.readContract({ ...reactive, functionName: "executor" }),
      scheduler.readContract({ ...reactive, functionName: "cronEnabled" }),
      scheduler.readContract({ address: reactiveSystem, abi: payable, functionName: "reserves", args: [application.reactive as Address] }),
      base.readContract({ address: callbackProxy, abi: payable, functionName: "reserves", args: [application.executor as Address] }),
    ]);
    return {
      admin,
      paused,
      laneEnabled: lane[1].enabled,
      policyVersion: lane[1].version,
      mirroredVersion: mirrored.version,
      connected: executor.toLowerCase() === application.executor,
      cronEnabled,
      reactiveReserves,
      executorReserves,
    };
  } catch {
    return null; // Shown as unavailable; never replaced with a guess.
  }
}

/** Sandbox is what the sample application offers an operator for creating real failures to recover from. */
export type Sandbox = { paused: boolean; send: Transaction; sendStarved: Transaction };

/** readSandbox returns the sample application's controls, or null for an operator's own contracts. */
export async function readSandbox(application: Application, owner: Address): Promise<Sandbox | null> {
  const sender = { address: application.sender as Address, abi: demoSenderAbi } as const;
  const amount = parseEther("1");
  try {
    const paused = await client(baseSepolia.id).readContract({ address: application.receiver as Address, abi: demoReceiverAbi, functionName: "paused" });
    const sendWith = async (gas: bigint): Promise<Transaction> => {
      const { nativeFee } = await client(sepolia.id).readContract({ ...sender, functionName: "quote", args: [owner, amount, zeroHash, gas] });
      const data = encodeFunctionData({ abi: demoSenderAbi, functionName: "send", args: [owner, amount, zeroHash, gas] });
      // LayerZero refunds what it does not use, so a margin covers the fee moving before the send.
      return { chainId: sepolia.id, to: sender.address, data, value: (nativeFee * 12n) / 10n };
    };
    // The sample receiver needs about 100,000 gas, so 40,000 is certain to run out.
    const [send, sendStarved] = await Promise.all([sendWith(200_000n), sendWith(40_000n)]);
    return { paused, send, sendStarved };
  } catch {
    return null;
  }
}

/** readPolicy returns the published policy and who may change it, or null when Base cannot be read. */
export async function readPolicy(application: Application): Promise<{ admin: Address; policy: DecodedPolicy } | null> {
  const registry = { address: application.registry as Address, abi: registryAbi } as const;
  const base = client(baseSepolia.id);
  try {
    const [admin, lane] = await Promise.all([
      base.readContract({ ...registry, functionName: "defaultAdmin" }),
      base.readContract({ ...registry, functionName: "lane", args: [application.laneId as `0x${string}`] }),
    ]);
    return { admin, policy: lane[1] };
  } catch {
    return null;
  }
}
