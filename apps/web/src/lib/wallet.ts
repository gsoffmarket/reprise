"use client";

// Browser wallets, found through EIP-6963 so several installed wallets can coexist. The page never holds
// keys: every transaction is built here, checked against the chain, and signed in the visitor's wallet.
import { useSyncExternalStore } from "react";
import {
  type Address,
  BaseError,
  type EIP1193Provider,
  type Hash,
  InternalRpcError,
  RpcRequestError,
  type TransactionReceipt,
  UnknownRpcError,
  createPublicClient,
  createWalletClient,
  custom,
  decodeErrorResult,
  getAddress,
  http,
  parseGwei,
} from "viem";
import { demoReceiverAbi, demoSenderAbi, executorAbi, reactiveAbi, registryAbi } from "@reprise/shared";
import { type Transaction, lasna, networks } from "./networks.ts";

type Wallet = { info: { uuid: string; name: string; icon: string; rdns: string }; provider: EIP1193Provider };
type State = { wallets: Wallet[]; connected: Wallet | null; account: Address | null };

const REMEMBERED = "reprise.wallet";
const initial: State = { wallets: [], connected: null, account: null };
let state = initial;
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

// Only a convenience: without storage the visitor reconnects after a reload.
function remembered(): string | null {
  try {
    return localStorage.getItem(REMEMBERED);
  } catch {
    return null;
  }
}

function remember(rdns: string | null) {
  try {
    if (rdns === null) localStorage.removeItem(REMEMBERED);
    else localStorage.setItem(REMEMBERED, rdns);
  } catch {
    // Storage is blocked; see above.
  }
}

function adopt(wallet: Wallet, account: Address) {
  wallet.provider.on("accountsChanged", ([next]) => {
    if (state.connected === wallet) set(next === undefined ? { connected: null, account: null } : { account: getAddress(next) });
  });
  set({ connected: wallet, account });
  remember(wallet.info.rdns);
}

// Nobody asked for this, so a wallet that refuses leaves the visitor disconnected rather than with an error.
async function restore(wallet: Wallet) {
  const [account] = await createWalletClient({ transport: custom(wallet.provider) }).getAddresses().catch(() => []);
  if (account !== undefined) adopt(wallet, account);
}

let discovering = false;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!discovering) {
    discovering = true;
    window.addEventListener("eip6963:announceProvider", (event) => {
      const wallet = (event as CustomEvent<Wallet>).detail;
      if (state.wallets.some((known) => known.info.uuid === wallet.info.uuid)) return;
      set({ wallets: [...state.wallets, wallet] });
      if (wallet.info.rdns === remembered()) void restore(wallet);
    });
    window.dispatchEvent(new Event("eip6963:requestProvider"));
  }
  return () => listeners.delete(listener);
}

/** useWallet returns the installed wallets and the connected account, if any. */
export function useWallet(): State {
  return useSyncExternalStore(subscribe, () => state, () => initial);
}

/** connect asks a wallet for its account. */
export async function connect(wallet: Wallet) {
  // Through viem because wallets may reject with plain objects, which it turns into typed errors.
  const [account] = await createWalletClient({ transport: custom(wallet.provider) }).requestAddresses();
  if (account === undefined) throw new Error("the wallet shared no Ethereum account");
  adopt(wallet, account);
}

/** disconnect forgets the account on this site; the wallet's own permission is the visitor's to revoke. */
export function disconnect() {
  remember(null);
  set({ connected: null, account: null });
}

/** reader returns a read-only client for a supported chain. */
export function reader(chainId: number) {
  const network = networks.find(({ chain }) => chain.id === chainId);
  if (network === undefined) throw new Error(`chain ${chainId} is not supported`);
  return createPublicClient({ transport: http(network.rpcUrl, { timeout: 20_000 }) });
}

async function switchTo(provider: EIP1193Provider, chainId: number) {
  const network = networks.find(({ chain }) => chain.id === chainId);
  if (network === undefined) throw new Error(`chain ${chainId} is not supported`);
  const wallet = createWalletClient({ transport: custom(provider) });
  if ((await wallet.getChainId()) === chainId) return;
  try {
    await wallet.switchChain({ id: chainId });
  } catch (error) {
    // 4902: the wallet does not know the chain yet. Anything else, such as a refusal, is the visitor's answer.
    if (!(error instanceof BaseError) || error.walk((cause) => (cause as { code?: number }).code === 4902) === null) throw error;
    await wallet.addChain({ chain: network.chain });
    await wallet.switchChain({ id: chainId });
  }
}

/** submit checks a transaction against the chain, then asks the connected wallet to sign and send it. */
export async function submit({ chainId, to, data, value }: Transaction): Promise<Hash> {
  const { connected, account } = state;
  if (connected === null || account === null) throw new Error("connect a wallet first");
  const client = reader(chainId);
  // Estimating runs the call, so a transaction that would revert is refused here, before anyone pays for it.
  const gas = ((await client.estimateGas({ account, to, data, value })) * 12n) / 10n;
  await switchTo(connected.provider, chainId);
  const wallet = createWalletClient({ account, transport: custom(connected.provider) });
  // Lasna's RPC refuses a transaction whose maximum fee passes 1 lREACT; wallets' default headroom does.
  const fees = chainId === lasna.id ? { maxFeePerGas: parseGwei("150"), maxPriorityFeePerGas: parseGwei("1") } : {};
  return wallet.sendTransaction({ chain: networks.find(({ chain }) => chain.id === chainId)?.chain, to, data, value, gas, ...fees });
}

/** confirmed waits for a transaction to be included. Callers check the receipt's status. */
export function confirmed(chainId: number, hash: Hash): Promise<TransactionReceipt> {
  return reader(chainId).waitForTransactionReceipt({ hash, timeout: 180_000 });
}

/** REVERTED is what operators are told when an included transaction failed. */
export const REVERTED = "the transaction was included but reverted; nothing changed";

const errors = [...registryAbi, ...executorAbi, ...reactiveAbi, ...demoReceiverAbi, ...demoSenderAbi].filter((entry) => entry.type === "error");

const causes: Record<string, string> = {
  NotReceiverOwner: "the connected account does not own the receiving app",
  AccessControlUnauthorizedAccount: "the connected account does not have permission for this",
  OwnableUnauthorizedAccount: "the connected account does not own this contract",
  OnlyAdminCanUnpause: "only the registry's admin can resume recovery",
  MessageAlreadyDelivered: "the message has already been delivered",
  NotOperator: "the connected account is not an operator of this application",
  NotEnrolledHere: "Reprise has not checked this message on Base Sepolia yet, so there is nothing to retry",
  LaneAlreadyRegistered: "this route already has a policy",
  ExecutorAlreadyBound: "an executor is already bound",
  ExecutorAlreadySet: "the scheduler is already connected",
  VersionNotNext: "the policy changed since this page loaded; reload and try again",
};

/** explain turns a failed wallet action into one sentence the operator can act on. */
export function explain(error: unknown): string {
  if (!(error instanceof BaseError)) return error instanceof Error ? error.message : String(error);
  if (error.walk((cause) => (cause as { code?: number }).code === 4001) !== null) return "you declined the request in your wallet";
  // -32002 from a wallet means it is still showing an earlier request. From a chain's RPC it is a timeout.
  const fromWallet = error.walk((cause) => cause instanceof RpcRequestError) === null;
  if (fromWallet && error.walk((cause) => (cause as { code?: number }).code === -32002) !== null) {
    return "your wallet already has a request waiting; open the wallet extension and answer it";
  }
  const source = error.walk((cause) => typeof (cause as { data?: unknown }).data === "string") as { data?: `0x${string}` } | null;
  if (source?.data !== undefined && source.data.length >= 10) {
    try {
      const decoded = decodeErrorResult({ abi: errors, data: source.data });
      if (decoded.errorName === "InvalidPolicy") return `the registry refuses this policy: ${String(decoded.args?.[0])}`;
      return causes[decoded.errorName] ?? `the contract refused: ${decoded.errorName}`;
    } catch {
      // Not one of our errors; the RPC's own message below says more.
    }
  }
  // For these two, viem's summary is generic and the wallet's own message is in the details.
  const generic = error instanceof InternalRpcError || error instanceof UnknownRpcError;
  return ((generic && error.details) || error.shortMessage).replace(/\.$/, "");
}
