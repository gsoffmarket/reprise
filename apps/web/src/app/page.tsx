import Link from "next/link";
import { ButtonLink, SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { copy } from "@/copy";
import { db } from "@/lib/db";
import { listMessages, messageEvents } from "@/lib/messages";
import { view } from "@/lib/timeline";

export const revalidate = 15;

// The hero shows the most recent message Reprise actually recovered, from the read model. If none is
// indexed yet, the panel is left out rather than filled with an example.
async function latestRecovery() {
  try {
    const messages = await listMessages(db(), 50);
    const recovered = messages.find((message) => message.deliveredBy === "reprise");
    if (recovered === undefined) return { recovered: null, total: messages.length, delivered: 0 };
    const events = await messageEvents(db(), recovered.messageId);
    const delivered = messages.filter((message) => message.deliveredBy === "reprise").length;
    return { recovered: { summary: recovered, message: view(events ?? []) }, total: messages.length, delivered };
  } catch {
    return null;
  }
}

export default async function Landing() {
  const live = await latestRecovery();
  const l = copy.landing;
  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="mx-auto grid max-w-[1200px] gap-12 px-4 pb-16 pt-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pt-24">
          <div>
            <p className="label">{l.descriptor}</p>
            <h1 className="mt-5 max-w-[14ch] text-[40px] leading-[1.05] tracking-[-0.02em] sm:text-[64px]">{l.headline}</h1>
            <p className="mt-6 max-w-[56ch] text-base leading-relaxed">{l.subhead}</p>
            <p className="mt-3 text-sm text-muted">{l.audience}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/app" variant="primary">{l.primary} →</ButtonLink>
              <ButtonLink href="/app/evidence" variant="ghost">{l.secondary}</ButtonLink>
            </div>
            <Link href="/guide" className="mt-5 inline-block text-sm text-periwinkle underline-offset-4 hover:underline">
              {l.tertiary}
            </Link>
          </div>

          {live?.recovered ? (
            <aside aria-label="Most recent live recovery" className="self-start rounded-xs border border-line bg-panel">
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <p className="label">Latest recovery · testnet</p>
                <Link href={`/app/messages/${live.recovered.summary.messageId}`} className="font-mono text-[12px] text-periwinkle hover:underline">
                  Open →
                </Link>
              </div>
              <dl className="divide-y divide-line">
                {[
                  [copy.message.causeLabel, live.recovered.message.cause],
                  [copy.message.decisionLabel, live.recovered.message.decision],
                  [copy.message.actionLabel, live.recovered.message.action],
                ].map(([term, text]) => (
                  <div key={term} className="grid grid-cols-[88px_1fr] gap-4 px-5 py-4">
                    <dt className="label pt-0.5">{term}</dt>
                    <dd className="text-sm leading-relaxed">{text}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-5 py-3 text-sm text-muted">
                Delivered in <Tx chainId="84532" hash={live.recovered.message.delivery?.txHash ?? ""} />
              </div>
            </aside>
          ) : null}
        </section>

        <section aria-labelledby="steps" className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <h2 id="steps" className="text-2xl tracking-[-0.015em]">{l.stepsTitle}</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {l.steps.map((step, index) => (
              <li key={step.title} className="rounded-xs border border-line bg-panel p-6">
                <p className="font-mono text-[13px] text-muted">0{index + 1}</p>
                <h3 className="mt-3 text-lg">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed">{step.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-muted">{l.evidenceLine}</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
