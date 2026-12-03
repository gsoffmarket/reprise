"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { type Address, type Hash, formatEther, getAddress, isAddress } from "viem";
import { baseSepolia, sepolia } from "viem/chains";
import { type Check, compatibility } from "@/lib/compatibility";
import { networks } from "@/lib/networks";
import { type Contracts, deposits, gasNeeded, setupSteps } from "@/lib/setup";
import { REVERTED, confirmed, explain, reader, submit, useWallet } from "@/lib/wallet";
import { Badge, ButtonLink, Tx } from "./ui";
import { WalletButton } from "./wallet-button";

// What has been signed so far. Kept in the browser so a closed tab resumes instead of deploying twice; the
// chain stays the source of truth, and nothing secret is stored.
type Run = { withDemo: boolean; contracts: Contracts; hashes: Record<string, Hash>; done: string[] };

const storageKey = (account: Address) => `reprise.setup.${account}`;

function load(account: Address): Run | null {
  try {
    const saved = localStorage.getItem(storageKey(account));
    return saved === null ? null : (JSON.parse(saved) as Run);
  } catch {
    return null;
  }
}

function save(account: Address, run: Run | null) {
  try {
    if (run === null) localStorage.removeItem(storageKey(account));
    else localStorage.setItem(storageKey(account), JSON.stringify(run));
  } catch {
    // Storage is blocked: the run still works, but closing the tab loses its place.
  }
}

type Funds = { chainId: number; name: string; symbol: string; balance: bigint; needed: bigint; faucet: string };

async function readFunds(account: Address, withDemo: boolean): Promise<Funds[]> {
  const gas = gasNeeded(withDemo);
  return Promise.all(
    networks
      .filter(({ chain }) => (gas[chain.id] ?? 0n) > 0n)
      .map(async ({ chain, faucet }) => {
        const client = reader(chain.id);
        const [balance, gasPrice] = await Promise.all([client.getBalance({ address: account }), client.getGasPrice()]);
        // Half again on gas, because the price moves between this check and the last signature.
        const needed = ((gas[chain.id] ?? 0n) * gasPrice * 3n) / 2n + (deposits[chain.id] ?? 0n);
        return { chainId: chain.id, name: chain.name, symbol: chain.nativeCurrency.symbol, balance, needed, faucet };
      }),
  );
}

function amount(value: bigint): string {
  const number = Number(formatEther(value));
  return number === 0 ? "0" : number < 0.0001 ? "< 0.0001" : number.toFixed(4);
}

function Panel({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`part-${number}`} className="rounded-xs border border-line bg-panel">
      <h2 id={`part-${number}`} className="flex items-center gap-3 border-b border-line px-5 py-4 text-base">
        <span className="font-mono text-[13px] text-periwinkle">{number}</span>
        {title}
      </h2>
      <div className="p-5">{children}</div>
    </section>
  );
}

const field = "mt-2 block min-h-11 w-full rounded-xs border border-steel bg-canvas px-3 font-mono text-[13px] text-ink";
const solid = "inline-flex min-h-11 items-center rounded-xs bg-indigo px-5 text-[13px] font-bold uppercase text-ink hover:bg-cobalt disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted";

/** SetupWizard deploys and wires one Reprise instance from the visitor's own wallet. */
export function SetupWizard() {
  const { account } = useWallet();
  const [run, setRun] = useState<Run | null>(null);
  const [withDemo, setWithDemo] = useState(true);
  const [sender, setSender] = useState("");
  const [receiver, setReceiver] = useState("");
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [funds, setFunds] = useState<Funds[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setRun(account === null ? null : load(account)), [account]);
  const planned = run?.withDemo ?? withDemo;
  useEffect(() => {
    if (account === null) return setFunds(null);
    let current = true;
    readFunds(account, planned).then(
      (next) => current && setFunds(next),
      () => current && setFunds(null),
    );
    return () => {
      current = false;
    };
  }, [account, planned]);

  if (account === null) {
    return (
      <Panel number={1} title="Connect the wallet that will own the instance">
        <p className="mb-5 max-w-[64ch] text-sm">
          Everything is deployed from your own wallet and belongs to it. Reprise never holds your keys or funds. Use a testnet wallet.
        </p>
        <WalletButton />
      </Panel>
    );
  }

  const steps = run === null ? [] : setupSteps(account, run.withDemo);
  const finished = run !== null && steps.every((step) => run.done.includes(step.id));
  const short = funds?.filter((chain) => chain.balance < chain.needed) ?? [];
  const bothGiven = isAddress(sender, { strict: false }) && isAddress(receiver, { strict: false });

  async function check() {
    if (account === null) return;
    setBusy("Reading your contracts…");
    setError(null);
    try {
      setChecks(await compatibility({ source: reader(sepolia.id), base: reader(baseSepolia.id) }, account, getAddress(sender), getAddress(receiver)));
    } catch (cause) {
      setError(explain(cause));
    }
    setBusy(null);
  }

  async function advance(from: Run) {
    if (account === null) return;
    let current = from;
    const update = (change: Partial<Run>) => {
      current = { ...current, ...change };
      save(account, current);
      setRun(current);
    };
    update({});
    setError(null);
    try {
      for (const step of setupSteps(account, current.withDemo)) {
        if (current.done.includes(step.id)) continue;
        let hash = current.hashes[step.id];
        if (hash === undefined) {
          setBusy(`Confirm in your wallet: ${step.title}`);
          hash = await submit(step.transaction(current.contracts));
          update({ hashes: { ...current.hashes, [step.id]: hash } });
        }
        setBusy(`Waiting for the chain: ${step.title}`);
        const receipt = await confirmed(step.chainId, hash);
        if (receipt.status === "reverted") {
          const { [step.id]: _, ...hashes } = current.hashes;
          update({ hashes });
          throw new Error(REVERTED);
        }
        const contracts = step.creates === undefined || !receipt.contractAddress ? current.contracts : { ...current.contracts, [step.creates]: getAddress(receipt.contractAddress) };
        update({ contracts, done: [...current.done, step.id] });
      }
    } catch (cause) {
      setError(explain(cause));
    }
    setBusy(null);
  }

  function start() {
    const contracts: Contracts = withDemo ? {} : { sender: getAddress(sender), receiver: getAddress(receiver) };
    void advance({ withDemo, contracts, hashes: {}, done: [] });
  }

  return (
    <div className="space-y-6">
      <Panel number={1} title="Your wallet">
        <WalletButton />
        {funds ? (
          <ul className="mt-5 grid gap-px overflow-hidden rounded-xs border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {funds.map((chain) => {
              const enough = chain.balance >= chain.needed;
              return (
                <li key={chain.chainId} className="bg-canvas p-4 text-sm">
                  <p className="text-body">{chain.name}</p>
                  <p className="mt-1 font-mono text-ink">
                    {amount(chain.balance)} {chain.symbol}
                  </p>
                  <p className="mt-1 text-[13px] text-muted">
                    Setup needs about {amount(chain.needed)}.{" "}
                    {enough ? <span className="text-lime">Enough.</span> : null}
                  </p>
                  {enough ? null : (
                    <a href={chain.faucet} target="_blank" rel="noreferrer" className="mt-2 inline-block text-periwinkle underline-offset-4 hover:underline">
                      Get test {chain.symbol} ↗
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </Panel>

      {run === null ? (
        <Panel number={2} title="Choose the application to protect">
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="sr-only">Application</legend>
            {[
              { value: true, title: "Create a sample application", body: "A sender on Ethereum Sepolia and a receiver on Base Sepolia that pays out test tokens. The quickest way to see a recovery." },
              { value: false, title: "Use my own LayerZero apps", body: "You own the receiver on Base Sepolia, and the sender enrolls its messages. We check both before you pay for anything." },
            ].map((option) => (
              <label key={option.title} className={`cursor-pointer rounded-xs border p-4 ${withDemo === option.value ? "border-periwinkle bg-raised" : "border-line hover:bg-raised"}`}>
                <span className="flex items-center gap-2 font-bold text-ink">
                  <input type="radio" name="application" checked={withDemo === option.value} onChange={() => setWithDemo(option.value)} className="accent-periwinkle" />
                  {option.title}
                </span>
                <span className="mt-2 block text-sm">{option.body}</span>
              </label>
            ))}
          </fieldset>

          {withDemo ? null : (
            <div className="mt-5 space-y-4">
              {[
                { label: "Sender on Ethereum Sepolia", value: sender, change: setSender },
                { label: "Receiver on Base Sepolia", value: receiver, change: setReceiver },
              ].map((input) => (
                <label key={input.label} className="block text-sm">
                  {input.label}
                  <input
                    value={input.value}
                    onChange={(event) => {
                      input.change(event.target.value.trim());
                      setChecks(null);
                    }}
                    placeholder="0x…"
                    spellCheck={false}
                    autoComplete="off"
                    className={field}
                  />
                </label>
              ))}
              <button type="button" onClick={check} disabled={!bothGiven || busy !== null} className="min-h-11 rounded-xs border border-periwinkle px-4 text-[13px] font-bold text-ink hover:bg-raised disabled:border-line disabled:text-muted">
                Check my contracts
              </button>
              {checks ? (
                <ul className="divide-y divide-line rounded-xs border border-line">
                  {checks.map((item) => (
                    <li key={item.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                      <Badge tone={item.passed ? "ok" : "fail"}>{item.passed ? "Yes" : "Fix"}</Badge>
                      <span className="text-ink">{item.label}</span>
                      {item.passed ? null : <span className="w-full text-muted">{item.fix}</span>}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <button type="button" onClick={start} disabled={busy !== null || short.length > 0 || (!withDemo && !checks?.every((item) => item.passed))} className={solid}>
              Start setup
            </button>
            <p className="text-sm text-muted">
              {short.length > 0
                ? `Add funds on ${short.map((chain) => chain.name).join(" and ")} first.`
                : `${setupSteps(account, withDemo).length} wallet confirmations. You can stop and resume at any point.`}
            </p>
          </div>
        </Panel>
      ) : (
        <Panel number={2} title={finished ? "Setup complete" : "Deploy and connect"}>
          <ol className="divide-y divide-line rounded-xs border border-line">
            {steps.map((step) => {
              const done = run.done.includes(step.id);
              const hash = run.hashes[step.id];
              return (
                <li key={step.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true" className={`font-mono ${done ? "text-lime" : "text-muted"}`}>
                      {done ? "✓" : "○"}
                    </span>
                    <span className={done ? "text-ink" : "text-body"}>{step.title}</span>
                    <span className="sr-only">{done ? "done" : "not done"}</span>
                  </span>
                  <span className="flex items-center gap-3 text-[13px] text-muted">
                    {networks.find(({ chain }) => chain.id === step.chainId)?.chain.name}
                    {hash ? <Tx chainId={String(step.chainId)} hash={hash} /> : null}
                  </span>
                </li>
              );
            })}
          </ol>
          {finished && run.contracts.registry ? (
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <ButtonLink href={`/app/applications/${run.contracts.registry.toLowerCase()}`} variant="primary">
                Open your application →
              </ButtonLink>
              <button
                type="button"
                onClick={() => {
                  save(account, null);
                  setRun(null);
                }}
                className="min-h-11 text-sm text-periwinkle underline-offset-4 hover:underline"
              >
                Set up another
              </button>
              <p className="w-full text-sm text-muted">It appears in the workspace about a minute after the last confirmation, once the indexer has found it on chain.</p>
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => advance(run)} disabled={busy !== null} className={solid}>
                {run.done.length === 0 ? "Start" : "Continue setup"}
              </button>
              <p className="text-sm text-muted">
                {run.done.length} of {steps.length} done
              </p>
            </div>
          )}
        </Panel>
      )}

      <div aria-live="polite">
        {busy ? <p className="text-sm text-amber">{busy}</p> : null}
        {error ? <p className="text-sm text-red">Stopped: {error}. Nothing already confirmed is lost.</p> : null}
      </div>
    </div>
  );
}
