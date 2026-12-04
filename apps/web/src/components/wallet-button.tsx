"use client";

import { useState } from "react";
import { short } from "@/lib/chains";
import { connect, disconnect, explain, useWallet } from "@/lib/wallet";

const button = "inline-flex min-h-11 items-center gap-2 rounded-xs border px-4 text-[13px] font-bold text-ink";

/** WalletButton connects an installed browser wallet, or shows the connected account. */
export function WalletButton() {
  const { wallets, account } = useWallet();
  const [error, setError] = useState<string | null>(null);

  if (account !== null) {
    return (
      <span className={`${button} border-line bg-panel font-normal`}>
        <span aria-hidden="true" className="size-2 rounded-full bg-lime" />
        <span className="font-mono">{short(account)}</span>
        <button type="button" onClick={disconnect} className="min-h-9 text-muted underline-offset-4 hover:text-ink hover:underline">
          Disconnect
        </button>
      </span>
    );
  }
  if (wallets.length === 0) {
    return (
      <p className="max-w-[34ch] text-sm text-muted">
        No browser wallet found.{" "}
        <a href="https://metamask.io/download" target="_blank" rel="noreferrer" className="text-periwinkle underline-offset-4 hover:underline">
          Install one ↗
        </a>{" "}
        and reload. Reading this workspace needs no wallet.
      </p>
    );
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {wallets.map((wallet) => (
          <button
            key={wallet.info.uuid}
            type="button"
            onClick={() => {
              setError(null);
              connect(wallet).catch((cause) => setError(explain(cause)));
            }}
            className={`${button} border-periwinkle hover:bg-raised`}
          >
            <img src={wallet.info.icon} alt="" className="size-5" />
            Connect {wallet.info.name}
          </button>
        ))}
      </div>
      {error ? <p role="alert" className="mt-2 text-sm text-red">Not connected: {error}.</p> : null}
    </div>
  );
}
