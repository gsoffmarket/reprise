import { PageIntro } from "@/components/page-intro";
import { Live } from "@/components/live";
import Link from "next/link";
import { Activity } from "@/components/activity";
import { MessageTable } from "@/components/message-table";
import { SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { copy } from "@/copy";
import { addressUrl, chainNames, short } from "@/lib/chains";
import { demoScope } from "@/lib/applications";
import { db } from "@/lib/db";
import { contracts, funding } from "@/lib/deployment";
import { utc } from "@/lib/format";
import { listMessages, policyEvent, recentEvents, stats } from "@/lib/messages";
import { decodePolicy } from "@reprise/shared";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

function Panel({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const id = title.toLowerCase().replaceAll(" ", "-");
  return (
    <section aria-labelledby={id} className="reveal flex flex-col rounded-xs border border-line bg-panel">
      <h2 id={id} className="border-b border-line px-5 py-3 text-base">
        {title}
      </h2>
      <div className="flex-1">{children}</div>
      {footer ? <div className="border-t border-line px-5 py-3 text-[13px] text-muted">{footer}</div> : null}
    </section>
  );
}

export default async function Overview() {
  const sql = db();
  const [messages, events, published, ledgers] = await Promise.all([listMessages(sql, 200, demoScope), recentEvents(sql, 10, demoScope), policyEvent(sql, demoScope.registry), funding()]);
  const summary = await stats(sql, messages, demoScope);
  const policy = published === null ? null : decodePolicy(published.encoded).policy;
  const counts = [
    { label: copy.overview.counts.enrolled, value: summary.enrolled, note: "Sent and enrolled from Sepolia" },
    { label: copy.overview.counts.delivered, value: summary.recovered, note: "Original packet re-executed" },
    { label: copy.overview.counts.external, value: summary.external, note: "Reprise stood down" },
    { label: "Paid twice", value: summary.duplicatePayouts, note: "Checked across all deliveries" },
  ];
  const seconds = (value: bigint) => `${value.toString()} s`;

  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          eyebrow="Demo application · Ethereum Sepolia → Base Sepolia"
          title={copy.overview.title}
          intro="Everything Reprise has seen and done for this application, counted from events on three chains."
          aside={<Live />}
        />
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {counts.map((count) => (
            <div key={count.label} className="reveal rounded-xs border border-line bg-panel p-5 transition-colors hover:border-periwinkle/60">
              <dt className="label">{count.label}</dt>
              <dd className="mt-3 font-mono text-[32px] leading-none text-ink">{count.value}</dd>
              <dd className="mt-2 text-[13px] text-muted">{count.note}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="recent" className="mt-10">
          <div className="flex items-center justify-between">
            <h2 id="recent" className="text-xl">
              {copy.overview.recent}
            </h2>
            <Link href="/app/messages" className="text-sm text-periwinkle underline-offset-4 hover:underline">
              All messages →
            </Link>
          </div>
          <div className="mt-4">
            <MessageTable messages={messages.slice(0, 6)} empty={copy.overview.empty} />
          </div>
        </section>

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <Panel title="Activity across chains" footer="Newest first. Rows with a message open its timeline.">
            <Activity events={events} />
          </Panel>
          <Panel
            title="Recovery policy"
            footer={
              published ? (
                <span className="flex flex-wrap items-center gap-2">
                  v{published.version}, published {utc(published.blockTime)} <Tx chainId="84532" hash={published.txHash} />
                </span>
              ) : undefined
            }
          >
            {policy ? (
              <dl className="divide-y divide-line text-sm">
                {[
                  ["Grace after send", seconds(policy.graceSeconds)],
                  ["Cooldown between checks", seconds(policy.cooldownSeconds)],
                  ["Recovery window", `${Number(policy.recoveryWindowSeconds) / 3600} h`],
                  ["Execution gas steps", policy.executionGasSteps.filter((step) => step > 0).map((step) => step.toLocaleString("en")).join(" → ")],
                  ["Attempts / checks per message", `${policy.maxExecutionAttempts} / ${policy.maxChecks}`],
                  ["Checks per hour", String(policy.maxChecksPerHour)],
                  ["Active messages", `up to ${policy.maxEnrolled}`],
                ].map(([term, value]) => (
                  <div key={term} className="flex flex-wrap justify-between gap-2 px-5 py-2.5">
                    <dt className="text-muted">{term}</dt>
                    <dd className="font-mono text-[13px] text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="p-5 text-sm text-muted">No policy published yet.</p>
            )}
          </Panel>
          <Panel title={copy.overview.reserves} footer="Read live from each chain's Reactive payment contract.">
            <dl className="divide-y divide-line text-sm">
              {[
                { label: "Reactive contract", chain: "Reactive Lasna", ledger: ledgers.reactive, unit: "lREACT" },
                { label: "Executor", chain: "Base Sepolia", ledger: ledgers.executor, unit: "ETH" },
              ].map((row) => (
                <div key={row.label} className="px-5 py-4">
                  <dt className="flex justify-between text-muted">
                    <span>{row.label}</span>
                    <span>{row.chain}</span>
                  </dt>
                  <dd className="mt-2 font-mono text-[20px] text-ink">
                    {row.ledger === null ? <span className="text-base text-muted">unavailable</span> : `${Number(row.ledger.reserves).toFixed(4)} ${row.unit}`}
                  </dd>
                  {row.ledger ? <dd className="mt-1 text-[13px] text-muted">Debt {row.ledger.debt}</dd> : null}
                </div>
              ))}
            </dl>
          </Panel>

        </div>

        <section aria-labelledby="deployment" className="reveal mt-8 rounded-xs border border-line bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <h2 id="deployment" className="text-base">
              {copy.overview.contracts}
            </h2>
            <span className="text-[13px] text-muted">Every address links to its chain&apos;s explorer.</span>
          </div>
          <ul className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
            {contracts.map((contract) => (
              <li key={contract.address} className="px-5 py-4 text-sm">
                <p className="text-body">{contract.label}</p>
                <p className="mt-1 text-[13px] text-muted">{chainNames[contract.chainId]}</p>
                <a href={addressUrl(contract.chainId, contract.address)} target="_blank" rel="noreferrer" className="mt-2 inline-block font-mono text-[13px] text-periwinkle hover:underline" title={contract.address}>
                  {short(contract.address)} ↗
                </a>
              </li>
            ))}
          </ul>
        </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
