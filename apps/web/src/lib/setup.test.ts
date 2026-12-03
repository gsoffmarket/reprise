// Runs the setup page's exact transactions against forks of the three live testnets, so a plan that the
// real LayerZero endpoint or Reactive system contract would refuse fails here. Needs Foundry's anvil.
import { type ChildProcess, spawn } from "node:child_process";
import { type Address, createPublicClient, createWalletClient, getAddress, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, sepolia } from "viem/chains";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { addressToBytes32, laneId, reactiveAbi, registryAbi } from "@reprise/shared";
import manifest from "../../../../deployments/testnet/manifest.json" with { type: "json" };
import { lasna, networks } from "./networks.ts";
import { type Contracts, laneOf, setupSteps } from "./setup.ts";

// Anvil's first published development account; it holds funds only on these local forks.
const account = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const forks: ChildProcess[] = [];
const ports = new Map<number, number>(networks.map(({ chain }, index) => [chain.id, 18_545 + index]));

function client(chainId: number) {
  return createPublicClient({ transport: http(`http://127.0.0.1:${ports.get(chainId)}`, { timeout: 60_000 }) });
}

beforeAll(async () => {
  for (const { chain, rpcUrl } of networks) {
    forks.push(spawn("anvil", ["--port", String(ports.get(chain.id)), "--fork-url", rpcUrl, "--hardfork", "cancun", "--silent"], { stdio: "ignore" }));
  }
  for (const { chain } of networks) {
    await vi.waitFor(() => client(chain.id).getChainId(), { timeout: 40_000, interval: 500 });
  }
}, 120_000);

afterAll(() => forks.forEach((fork) => fork.kill()));

test("setup produces a bound, registered instance running the published code", async () => {
  const contracts: Contracts = {};
  for (const step of setupSteps(account.address, true)) {
    const wallet = createWalletClient({ account, transport: http(`http://127.0.0.1:${ports.get(step.chainId)}`, { timeout: 60_000 }) });
    const { to, data, value } = step.transaction(contracts);
    const hash = await wallet.sendTransaction({ chain: null, to, data, value });
    const receipt = await client(step.chainId).waitForTransactionReceipt({ hash });
    expect(receipt.status, step.title).toBe("success");
    if (step.creates !== undefined) contracts[step.creates] = getAddress(receipt.contractAddress as Address);
  }

  const { registry, reactive, executor, sender, receiver } = contracts as Required<Contracts>;
  const base = client(baseSepolia.id);
  expect(await base.readContract({ address: registry, abi: registryAbi, functionName: "executor" })).toBe(executor);
  expect(await client(lasna.id).readContract({ address: reactive, abi: reactiveAbi, functionName: "executor" })).toBe(executor);
  const id = laneId(laneOf(sender, receiver), BigInt(baseSepolia.id));
  const [lane, policy] = await base.readContract({ address: registry, abi: registryAbi, functionName: "lane", args: [id] });
  expect(policy.version).toBe(1n);
  expect(lane.sender).toBe(addressToBytes32(sender));
  // The indexer only follows instances whose code matches the published deployment.
  const published = await client(lasna.id).getCode({ address: manifest.reactive as Address });
  expect(await client(lasna.id).getCode({ address: reactive })).toBe(published);
  expect(await client(sepolia.id).getCode({ address: sender })).not.toBeUndefined();
}, 240_000);
