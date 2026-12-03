"use client";

import Link from "next/link";

/** Error shows a plain explanation and a reference the visitor can quote; never a stack trace. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="mx-auto max-w-[760px] px-4 py-24 sm:px-6">
      <p className="label">Something went wrong</p>
      <h1 className="mt-4 text-[32px] leading-tight tracking-[-0.02em]">This page could not load its chain data.</h1>
      <p className="mt-4 max-w-[60ch] leading-relaxed text-muted">
        The read model or an RPC endpoint did not answer in time. Recovery itself runs on-chain and is not affected. Try again, or check the status page.
      </p>
      {error.digest ? <p className="mt-4 font-mono text-[13px] text-muted">Reference {error.digest}</p> : null}
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={reset} className="inline-flex min-h-11 items-center rounded-xs bg-indigo px-5 text-[13px] font-bold uppercase text-ink hover:bg-cobalt">
          Try again
        </button>
        <Link href="/status" className="inline-flex min-h-11 items-center rounded-xs border border-periwinkle px-5 text-[13px] font-bold uppercase text-ink hover:bg-raised">
          Status
        </Link>
      </div>
    </main>
  );
}
