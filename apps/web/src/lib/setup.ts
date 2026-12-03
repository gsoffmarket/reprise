// The transactions that set up one Reprise instance, in dependency order: the reactive contract needs the
// registry's address and the executor needs the reactive contract's. Pure data, so the browser wizard and
// the fork test run the same plan. Mirrors packages/contracts/script/Deploy.s.sol; change both together.
import { type Address, type Hex, encodeDeployData, encodeFunctionData, parseAbi, parseEther } from "viem";
import { baseSepolia, sepolia } from "viem/chains";
import {
  addressToBytes32,
  demoReceiverAbi,
  demoSenderAbi,
  demoTokenAbi,
  executorAbi,
  laneId,
  reactiveAbi,
  registryAbi,
} from "@reprise/shared";
import {
  demoReceiverBytecode,
  demoSenderBytecode,
  demoTokenBytecode,
  executorBytecode,
  reactiveBytecode,
  registryBytecode,
} from "@reprise/shared/bytecode";
import { type Transaction, callbackProxy, destinationEid, endpoint, lasna, reactiveSystem, sourceEid } from "./networks.ts";

const payable = parseAbi(["function depositTo(address) payable"]);

/** defaultPolicy is the policy every measured result on this site ran under. */
export const defaultPolicy = {
  version: 1n,
  graceSeconds: 30n,
  cooldownSeconds: 20n,
  callbackTimeoutSeconds: 180n,
  recoveryWindowSeconds: 86_400n,
  executionGasSteps: [150_000, 250_000, 400_000],
  callbackGasLimit: 1_000_000n,
  maxExecutionAttempts: 3,
  maxChecks: 8,
  maxChecksPerHour: 24,
  maxEnrolled: 12,
  maxPayloadBytes: 512,
  allowGasRecovery: true,
  allowConditionRecovery: true,
  allowTimeoutRecovery: true,
  enabled: true,
} as const;

/** reserves are the opening balances: a reaction costs about 0.015 lREACT, a Base callback far less. */
export const reserves = { reactive: parseEther("1"), executor: parseEther("0.001") };

/** Contracts are the addresses a setup run collects as it goes. */
export type Contracts = { token?: Address; receiver?: Address; registry?: Address; sender?: Address; reactive?: Address; executor?: Address };

/** Step is one wallet confirmation. `creates` names the contract whose address its receipt supplies. */
export type Step = { id: string; chainId: number; title: string; creates?: keyof Contracts; transaction: (contracts: Contracts) => Transaction };

function need(contracts: Contracts, name: keyof Contracts): Address {
  const address = contracts[name];
  if (address === undefined) throw new Error(`setup step ran before the ${name} contract exists`);
  return address;
}

/** laneOf is the route an instance recovers: the sender on Ethereum Sepolia to the receiver on Base. */
export function laneOf(sender: Address, receiver: Address) {
  return {
    srcChainId: BigInt(sepolia.id),
    srcEid: sourceEid,
    sender: addressToBytes32(sender),
    noticeEmitter: sender,
    dstEid: destinationEid,
    receiver,
    endpoint,
    readinessAdapter: receiver,
  };
}

/** setupSteps plans an instance for `owner`. With `withDemo` it first deploys a sample application; without
 * it, `contracts` must already hold the operator's own sender and receiver. */
export function setupSteps(owner: Address, withDemo: boolean): Step[] {
  const base = baseSepolia.id;
  const demo: Step[] = [
    {
      id: "token",
      chainId: base,
      title: "Create a test token",
      creates: "token",
      transaction: () => ({ chainId: base, data: encodeDeployData({ abi: demoTokenAbi, bytecode: demoTokenBytecode, args: [owner, parseEther("1000000")] }) }),
    },
    {
      id: "receiver",
      chainId: base,
      title: "Create the receiving app",
      creates: "receiver",
      transaction: (c) => ({
        chainId: base,
        data: encodeDeployData({ abi: demoReceiverAbi, bytecode: demoReceiverBytecode, args: [endpoint, owner, need(c, "token")] }),
      }),
    },
    {
      id: "inventory",
      chainId: base,
      title: "Give the receiving app tokens to pay out",
      transaction: (c) => ({
        chainId: base,
        to: need(c, "token"),
        data: encodeFunctionData({ abi: demoTokenAbi, functionName: "transfer", args: [need(c, "receiver"), parseEther("100000")] }),
      }),
    },
    {
      id: "sender",
      chainId: sepolia.id,
      title: "Create the sending app",
      creates: "sender",
      transaction: (c) => ({
        chainId: sepolia.id,
        data: encodeDeployData({
          abi: demoSenderAbi,
          bytecode: demoSenderBytecode,
          args: [endpoint, owner, BigInt(base), destinationEid, endpoint, need(c, "receiver")],
        }),
      }),
    },
    {
      id: "sender-peer",
      chainId: sepolia.id,
      title: "Point the sending app at the receiving app",
      transaction: (c) => ({
        chainId: sepolia.id,
        to: need(c, "sender"),
        data: encodeFunctionData({ abi: demoSenderAbi, functionName: "setPeer", args: [destinationEid, addressToBytes32(need(c, "receiver"))] }),
      }),
    },
    {
      id: "receiver-peer",
      chainId: base,
      title: "Let the receiving app accept its messages",
      transaction: (c) => ({
        chainId: base,
        to: need(c, "receiver"),
        data: encodeFunctionData({ abi: demoReceiverAbi, functionName: "setPeer", args: [sourceEid, addressToBytes32(need(c, "sender"))] }),
      }),
    },
  ];
  const instance: Step[] = [
    {
      id: "registry",
      chainId: base,
      title: "Create your recovery registry",
      creates: "registry",
      transaction: (c) => ({ chainId: base, data: encodeDeployData({ abi: registryAbi, bytecode: registryBytecode, args: [owner, need(c, "receiver"), endpoint] }) }),
    },
    {
      id: "reactive",
      chainId: lasna.id,
      title: "Create your reactive scheduler",
      creates: "reactive",
      transaction: (c) => {
        const receiver = need(c, "receiver");
        const sender = need(c, "sender");
        const route = {
          sourceChainId: BigInt(sepolia.id),
          sourceEmitter: sender,
          destinationChainId: BigInt(base),
          endpoint,
          receiver,
          registry: need(c, "registry"),
          readinessEmitter: receiver,
          laneId: laneId(laneOf(sender, receiver), BigInt(base)),
        };
        return { chainId: lasna.id, data: encodeDeployData({ abi: reactiveAbi, bytecode: reactiveBytecode, args: [owner, route] }) };
      },
    },
    {
      id: "reactive-funds",
      chainId: lasna.id,
      title: "Fund the scheduler with 1 lREACT",
      transaction: (c) => ({
        chainId: lasna.id,
        to: reactiveSystem,
        value: reserves.reactive,
        data: encodeFunctionData({ abi: payable, functionName: "depositTo", args: [need(c, "reactive")] }),
      }),
    },
    {
      id: "executor",
      chainId: base,
      title: "Create your recovery executor",
      creates: "executor",
      transaction: (c) => ({
        chainId: base,
        data: encodeDeployData({ abi: executorAbi, bytecode: executorBytecode, args: [callbackProxy, need(c, "reactive"), need(c, "registry")] }),
      }),
    },
    {
      id: "executor-funds",
      chainId: base,
      title: "Fund the executor with 0.001 ETH",
      transaction: (c) => ({
        chainId: base,
        to: callbackProxy,
        value: reserves.executor,
        data: encodeFunctionData({ abi: payable, functionName: "depositTo", args: [need(c, "executor")] }),
      }),
    },
    {
      id: "bind",
      chainId: base,
      title: "Bind the executor to the registry",
      transaction: (c) => ({
        chainId: base,
        to: need(c, "registry"),
        data: encodeFunctionData({ abi: registryAbi, functionName: "bindExecutor", args: [need(c, "executor")] }),
      }),
    },
    {
      id: "listen",
      chainId: lasna.id,
      title: "Connect the scheduler to the executor",
      transaction: (c) => ({
        chainId: lasna.id,
        to: need(c, "reactive"),
        data: encodeFunctionData({ abi: reactiveAbi, functionName: "setExecutor", args: [need(c, "executor")] }),
      }),
    },
    // Last, because the first policy is what makes the instance active and visible in the workspace.
    {
      id: "policy",
      chainId: base,
      title: "Publish the recovery policy",
      transaction: (c) => ({
        chainId: base,
        to: need(c, "registry"),
        data: encodeFunctionData({
          abi: registryAbi,
          functionName: "registerLane",
          args: [laneOf(need(c, "sender"), need(c, "receiver")), defaultPolicy],
        }),
      }),
    },
  ];
  return withDemo ? [...demo, ...instance] : instance;
}

/** gasNeeded is the total gas a setup run spends on each chain, rounded up from the measured deployment
 * in deployments/testnet/transactions.json. */
export function gasNeeded(withDemo: boolean): Record<number, bigint> {
  return { [sepolia.id]: withDemo ? 8_500_000n : 0n, [baseSepolia.id]: withDemo ? 8_500_000n : 7_000_000n, [lasna.id]: 4_200_000n };
}

/** deposits are the reserves a setup run pays in on each chain, on top of gas. */
export const deposits: Record<number, bigint> = { [baseSepolia.id]: reserves.executor, [lasna.id]: reserves.reactive };
