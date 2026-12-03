import Link from "next/link";
import { RouteStrip, SignalField } from "@/components/signal-field";
import { ButtonLink, SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { copy } from "@/copy";
import { demoScope } from "@/lib/applications";
import { db } from "@/lib/db";
import { contracts } from "@/lib/deployment";
import { addressUrl, short } from "@/lib/chains";
import { listMessages, messageEvents, stats } from "@/lib/messages";
import { view } from "@/lib/timeline";

export const revalidate = 15;

// Everything numeric on this page is read from the indexed chain events. If the read model is
// unreachable the live sections are left out rather than filled with examples.
async function live() {
  try {
    const messages = await listMessages(db(), 200, demoScope);
    const summary = await stats(db(), messages, demoScope);
    const recovered = messages.find((message) => message.deliveredBy === "reprise");
    const events = recovered === undefined ? null : await messageEvents(db(), recovered.messageId);
    return { summary, recovered: recovered && events ? { id: recovered.messageId, message: view(events) } : null };
  } catch {
    return null;
  }
}

const cases = [
  {
    label: "Receiver paused",
    title: "Waits for the app, then retries the original",
    body: "Reprise checks the verified commitment and sees the receiver is not ready, so it attempts no delivery. When the app emits RecoveryReady, the Reactive Network wakes the scheduler and the original packet is delivered.",
    run: "2026-12-03-condition-recovery",
  },
  {
    label: "Gas too low",
    title: "Retries with the next gas step, within a cap",
    body: "The app sent too little execution gas and the first delivery ran out. Reprise retries with the first policy step above the gas the app enrolled, never a value taken from a public alert.",
    run: "2026-12-03-gas-recovery",
  },
  {
    label: "Someone else delivered",
    title: "Stands down instead of paying twice",
    body: "If another executor delivers first, the endpoint commitment disappears. Reprise stops with NO_PENDING, and the workspace credits the delivery to whoever actually made it.",
    run: "2026-12-03-executor-race",
  },
];

const guarantees = [
  "Never sends a new source message or creates a new GUID",
  "Never calls the endpoint unless its pending commitment equals the enrolled packet",
  "Never trusts a public alert for packet bytes, gas or timing",
  "Never resets a message's check or attempt budget",
  "Never calls clear, skip, burn or nilify",
  "Keeps working with every Reprise server switched off",
];

const chains = [
  {
    name: "Ethereum Sepolia",
    role: "Source",
    parts: [{ title: "Your OApp + RepriseSourceNotice", body: "Sends the message and enrolls the exact packet in the same transaction." }],
    contract: contracts[0],
  },
  {
    name: "Reactive Lasna",
    role: "Scheduler",
    parts: [{ title: "RepriseReactive", body: "Subscribes to enrollments, alerts, policy, readiness and results; requests at most one callback per reaction." }],
    contract: contracts[1],
  },
  {
    name: "Base Sepolia",
    role: "Authority and execution",
    parts: [
      { title: "RecoveryRegistry", body: "Versioned policy, pause and cancel. The source of truth." },
      { title: "RecoveryExecutor", body: "Re-checks everything, then calls lzReceive with the original packet and bounded gas." },
    ],
    contract: contracts[3],
  },
];

export default async function Landing() {
  const data = await live();
  const l = copy.landing;
  const metrics = data
    ? [
        { value: String(data.summary.recovered), label: "Messages recovered by Reprise" },
        { value: String(data.summary.external), label: "External deliveries detected" },
        { value: String(data.summary.duplicatePayouts), label: "Messages paid twice" },
        {
          value: data.summary.reactionSecondsMedian === null ? "n/a" : `${data.summary.reactionSecondsMedian} s`,
          label: "Median from trigger to delivery",
        },
      ]
    : null;

  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="relative overflow-hidden">
        <SignalField className="pointer-events-none absolute inset-0 h-full w-full opacity-50" />
        <section className="relative mx-auto grid max-w-[1200px] items-start gap-12 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:pt-24">
          <div>
            <p className="label">{l.descriptor}</p>
            <h1 className="mt-5 max-w-[15ch] text-[40px] leading-[1.04] tracking-[-0.02em] sm:text-[60px]">{l.headline}</h1>
            <p className="mt-6 max-w-[54ch] text-base leading-relaxed">{l.subhead}</p>
            <p className="mt-3 text-sm text-muted">{l.audience}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/app" variant="primary">{l.primary} →</ButtonLink>
              <ButtonLink href="/app/evidence" variant="ghost">{l.secondary}</ButtonLink>
            </div>
            <Link href="/app/applications/new" className="mt-5 inline-block text-sm text-periwinkle underline-offset-4 hover:underline">
              {l.tertiary}
            </Link>
          </div>

          {data?.recovered ? (
            <aside aria-label="Most recent recovery" className="rounded-xs border border-line bg-panel lg:mt-10">
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <p className="label">Latest recovery · testnet</p>
                <Link href={`/app/messages/${data.recovered.id}`} className="font-mono text-[12px] text-periwinkle hover:underline">
                  Full timeline →
                </Link>
              </div>
              <dl className="divide-y divide-line">
                {[
                  [copy.message.causeLabel, data.recovered.message.cause],
                  [copy.message.decisionLabel, data.recovered.message.decision],
                  [copy.message.actionLabel, data.recovered.message.action],
                ].map(([term, text]) => (
                  <div key={term} className="grid grid-cols-[88px_1fr] gap-4 px-5 py-4">
                    <dt className="label pt-0.5">{term}</dt>
                    <dd className="text-sm leading-relaxed">{text}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-5 py-3 text-sm text-muted">
                Delivered on Base Sepolia in <Tx chainId="84532" hash={data.recovered.message.delivery?.txHash ?? ""} />
              </div>
            </aside>
          ) : null}
        </section>
        </div>

        <section aria-labelledby="replay" className="border-t border-line">
          <div className="mx-auto max-w-[1200px] px-4 pt-8 sm:px-6">
            <h2 id="replay" className="label">
              One recovery, replayed
            </h2>
            <p className="sr-only">
              Ethereum Sepolia sends the message; the original delivery fails on Base Sepolia; Reactive Lasna reacts and asks Base to check again; the
              original message is delivered once.
            </p>
          </div>
          <RouteStrip className="mx-auto block h-[240px] w-full max-w-[1200px]" />
        </section>

        {metrics ? (
          <section aria-labelledby="measured" className="border-y border-line bg-panel">
            <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
              <h2 id="measured" className="label">
                Measured on testnet · counted from chain events
              </h2>
              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
                {metrics.map((metric) => (
                  <div key={metric.label} className="flex flex-col-reverse">
                    <dt className="mt-3 text-sm text-muted">{metric.label}</dt>
                    <dd className="font-mono text-[40px] leading-none text-ink">{metric.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
        ) : null}

        <section aria-labelledby="cases" className="mx-auto max-w-[1200px] px-4 pt-20 sm:px-6">
          <p className="label">What it handles</p>
          <h2 id="cases" className="mt-3 max-w-[24ch] text-[32px] leading-tight tracking-[-0.02em]">
            Three ways a verified message gets stuck, and what Reprise does about each.
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {cases.map((item) => (
              <article key={item.label} className="reveal flex flex-col rounded-xs border border-line bg-panel p-6 transition-colors hover:border-periwinkle/60">
                <p className="font-mono text-[12px] uppercase text-amber">{item.label}</p>
                <h3 className="mt-4 text-lg leading-snug">{item.title}</h3>
                <p className="mt-3 flex-1 text-sm leading-relaxed">{item.body}</p>
                <Link href={`/app/evidence#${item.run}`} className="mt-6 text-sm text-periwinkle underline-offset-4 hover:underline">
                  See the recorded run →
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="architecture" className="mx-auto max-w-[1200px] px-4 pt-24 sm:px-6">
          <p className="label">How it is built</p>
          <h2 id="architecture" className="mt-3 max-w-[26ch] text-[32px] leading-tight tracking-[-0.02em]">
            Three chains, one loop, no bot of ours in the middle.
          </h2>
          <ol className="mt-10 grid gap-4 lg:grid-cols-3">
            {chains.map((chain, index) => (
              <li key={chain.name} className="reveal relative rounded-xs border border-line transition-colors hover:border-periwinkle/60">
                <div className="flex items-center justify-between border-b border-line px-5 py-3">
                  <span className="font-mono text-[12px] uppercase text-muted">
                    0{index + 1} · {chain.role}
                  </span>
                  <span className="text-sm text-ink">{chain.name}</span>
                </div>
                <div className="space-y-4 p-5">
                  {chain.parts.map((part) => (
                    <div key={part.title}>
                      <p className="font-mono text-[13px] text-periwinkle">{part.title}</p>
                      <p className="mt-1 text-sm leading-relaxed">{part.body}</p>
                    </div>
                  ))}
                  <a
                    href={addressUrl(chain.contract.chainId, chain.contract.address)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block font-mono text-[12px] text-muted hover:text-ink"
                  >
                    {short(chain.contract.address)} on explorer ↗
                  </a>
                </div>
                {index < chains.length - 1 ? (
                  <span aria-hidden="true" className="absolute -right-3 top-1/2 hidden -translate-y-1/2 bg-canvas px-1 font-mono text-muted lg:block">
                    →
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[80ch] text-sm leading-relaxed text-muted">
            The indexer and this workspace only read. In the first recorded run no Reprise server existed yet: the recovery finished at 15:56 UTC and the indexer
            was first started at 16:06 UTC.
          </p>
        </section>

        <section aria-labelledby="guarantees" className="mx-auto max-w-[1200px] px-4 pt-24 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="label">Bounded by design</p>
              <h2 id="guarantees" className="mt-3 max-w-[18ch] text-[32px] leading-tight tracking-[-0.02em]">
                What Reprise will never do.
              </h2>
              <p className="mt-4 max-w-[44ch] text-sm leading-relaxed text-muted">
                Each rule is enforced on-chain by the executor or the registry, and covered by tests against the real LayerZero endpoint.
              </p>
            </div>
            <ul className="reveal grid gap-px overflow-hidden rounded-xs border border-line bg-line sm:grid-cols-2">
              {guarantees.map((guarantee) => (
                <li key={guarantee} className="flex gap-3 bg-canvas p-5 text-sm leading-relaxed">
                  <span aria-hidden="true" className="font-mono text-lime">
                    ✓
                  </span>
                  {guarantee}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-label="Get started" className="mt-24 bg-indigo">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 px-4 py-10 sm:px-6">
            <p className="max-w-[40ch] text-xl font-bold leading-snug text-ink">
              Deploy your own instance from your wallet and recover a real testnet message.
            </p>
            <Link href="/app/applications/new" className="inline-flex min-h-11 items-center rounded-xs border border-ink px-5 text-[13px] font-bold uppercase text-ink hover:bg-cobalt">
              Set up recovery →
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter flush />
    </>
  );
}
