import { MessageTable } from "@/components/message-table";
import { SiteFooter, SiteHeader } from "@/components/ui";
import { copy } from "@/copy";
import { addressUrl, short } from "@/lib/chains";
import { db } from "@/lib/db";
import { contracts, funding } from "@/lib/deployment";
import { listMessages } from "@/lib/messages";

export const dynamic = "force-dynamic";

export default async function Overview() {
  const [messages, ledgers] = await Promise.all([listMessages(db(), 100), funding()]);
  const counts = [
    { label: copy.overview.counts.enrolled, value: messages.length },
    { label: copy.overview.counts.waiting, value: messages.filter((m) => m.deliveredBy === null).length },
    { label: copy.overview.counts.delivered, value: messages.filter((m) => m.deliveredBy === "reprise").length },
    { label: copy.overview.counts.external, value: messages.filter((m) => m.deliveredBy === "external").length },
  ];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
        <h1 className="text-[32px] tracking-[-0.02em]">{copy.overview.title}</h1>
        <p className="mt-2 text-sm text-muted">Demo application on testnet. Counts come from indexed chain events, latest {messages.length} messages.</p>

        <dl className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
          {counts.map((count) => (
            <div key={count.label} className="rounded-xs border border-line bg-panel p-5">
              <dt className="label">{count.label}</dt>
              <dd className="mt-3 font-mono text-[32px] text-ink">{count.value}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-12 text-xl">{copy.overview.recent}</h2>
        <div className="mt-4">
          <MessageTable messages={messages.slice(0, 10)} />
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="deployment" className="rounded-xs border border-line bg-panel p-6">
            <h2 id="deployment" className="text-xl">{copy.overview.contracts}</h2>
            <ul className="mt-4 divide-y divide-line">
              {contracts.map((contract) => (
                <li key={contract.address} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <span>{contract.label}</span>
                  <a href={addressUrl(contract.chainId, contract.address)} target="_blank" rel="noreferrer" className="font-mono text-periwinkle hover:underline" title={contract.address}>
                    {short(contract.address)}
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="funding" className="rounded-xs border border-line bg-panel p-6">
            <h2 id="funding" className="text-xl">{copy.overview.reserves}</h2>
            <dl className="mt-4 divide-y divide-line text-sm">
              {[
                { label: "Reactive contract (Lasna)", ledger: ledgers.reactive, unit: "lREACT" },
                { label: "Executor (Base Sepolia)", ledger: ledgers.executor, unit: "ETH" },
              ].map((row) => (
                <div key={row.label} className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>{row.label}</dt>
                  <dd className="font-mono">
                    {row.ledger === null ? <span className="text-muted">unavailable</span> : `${Number(row.ledger.reserves).toFixed(4)} ${row.unit} · debt ${row.ledger.debt}`}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] text-muted">Read live from each chain&apos;s Reactive payment contract.</p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
