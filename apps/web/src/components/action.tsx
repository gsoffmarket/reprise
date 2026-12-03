"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import type { Hash } from "viem";
import { short } from "@/lib/chains";
import type { Transaction } from "@/lib/networks";
import { REVERTED, confirmed, explain, submit, useWallet } from "@/lib/wallet";
import { Tx } from "./ui";

type Progress = { state: "idle" | "signing" | "confirming" | "done" } | { state: "failed"; reason: string };

/** Action sends one operator transaction from the connected wallet and reports what happened to it. Only
 * `owner` can use it; everyone else sees who can. `prepare` builds the transaction when it depends on input. */
export function Action({ owner, prepare, transaction, children }: { owner: string; children: ReactNode; transaction?: Transaction; prepare?: () => Transaction }) {
  const { account } = useWallet();
  const router = useRouter();
  const [progress, setProgress] = useState<Progress>({ state: "idle" });
  const [sent, setSent] = useState<{ chainId: number; hash: Hash } | null>(null);
  const allowed = account?.toLowerCase() === owner.toLowerCase();
  const busy = progress.state === "signing" || progress.state === "confirming";

  async function run() {
    setSent(null);
    setProgress({ state: "signing" });
    try {
      const request = transaction ?? prepare?.();
      if (request === undefined) return;
      const hash = await submit(request);
      setSent({ chainId: request.chainId, hash });
      setProgress({ state: "confirming" });
      const receipt = await confirmed(request.chainId, hash);
      setProgress(receipt.status === "success" ? { state: "done" } : { state: "failed", reason: REVERTED });
      router.refresh();
    } catch (error) {
      setProgress({ state: "failed", reason: explain(error) });
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={run}
        disabled={!allowed || busy}
        title={allowed ? undefined : `Only ${owner} can do this`}
        className="inline-flex min-h-11 items-center rounded-xs border border-periwinkle px-4 text-[13px] font-bold text-ink hover:bg-raised disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:hover:bg-transparent"
      >
        {progress.state === "signing" ? "Confirm in your wallet…" : progress.state === "confirming" ? "Waiting for the chain…" : children}
      </button>
      <div aria-live="polite" className="text-[13px]">
        {progress.state === "failed" ? <p className="mt-2 text-red">Not done: {progress.reason}.</p> : null}
        {progress.state === "done" ? <p className="mt-2 text-lime">Confirmed.</p> : null}
        {sent ? (
          <p className="mt-1 text-muted">
            Transaction <Tx chainId={String(sent.chainId)} hash={sent.hash} />
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** OwnerNote tells a visitor whether the controls on this page are theirs to use. */
export function OwnerNote({ owner }: { owner: string }) {
  const { account } = useWallet();
  if (account === null) return <p className="text-sm text-muted">Connect the wallet that owns this application ({short(owner)}) to use these controls.</p>;
  if (account.toLowerCase() === owner.toLowerCase()) return <p className="text-sm text-lime">You own this application. Every change below is signed in your wallet.</p>;
  return <p className="text-sm text-amber">Connected as {short(account)}. Only the owner, {short(owner)}, can use these controls.</p>;
}
