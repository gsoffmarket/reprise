import { PageIntro } from "@/components/page-intro";
import Link from "next/link";
import { SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { copy } from "@/copy";
import { chainNames } from "@/lib/chains";
import { resultLabel, resultText, runs } from "@/lib/evidence";

export const metadata = { title: "Evidence" };

export default function Evidence() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro eyebrow="Recorded testnet runs" title={copy.evidence.title} intro={copy.evidence.intro} />
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
        <nav aria-label="Recorded runs" className="grid gap-3 md:grid-cols-3">
          {runs.map((run, index) => (
            <a key={run.slug} href={`#${run.slug}`} className="rounded-xs border border-line bg-panel p-5 transition-colors hover:border-periwinkle">
              <p className="font-mono text-[12px] uppercase text-muted">
                Run 0{index + 1} · {run.date}
              </p>
              <p className="mt-2 text-ink">{run.title}</p>
            </a>
          ))}
        </nav>
        {runs.map((run) => (
          <article key={run.slug} id={run.slug} className="reveal mt-10 scroll-mt-6 rounded-xs border border-line bg-panel">
            <header className="border-b border-line px-6 py-5">
              <p className="font-mono text-[12px] uppercase text-muted">
                {run.date} · {run.messages.length} message{run.messages.length === 1 ? "" : "s"} ·{" "}
                <a href={`https://github.com/gsoffmarket/reprise/blob/main/evidence/runs/${run.slug}.json`} className="text-periwinkle hover:underline">
                  raw record ↗
                </a>
              </p>
              <h2 className="mt-2 text-2xl tracking-[-0.015em]">{run.title}</h2>
              <p className="mt-2 max-w-[80ch] leading-relaxed">{run.headline}</p>
            </header>
            <div className="grid gap-8 p-6 lg:grid-cols-2">
              <section className="min-w-0">
                <h3 className="label">Controlled conditions</h3>
                <p className="mt-2 text-sm leading-relaxed">{run.controlledConditions}</p>
                <h3 className="label mt-6">Operator actions</h3>
                <ul className="mt-2 space-y-2 text-sm">
                  {run.operatorActions.map((action) => (
                    <li key={action.tx} className="flex flex-wrap items-center gap-x-3">
                      <span className="text-muted">{chainNames[String(action.chainId)]}</span>
                      <span>{action.action}</span>
                      <Tx chainId={String(action.chainId)} hash={action.tx} />
                    </li>
                  ))}
                </ul>
                <h3 className="label mt-6">Original failure</h3>
                <p className="mt-2 text-sm">{run.originalFailure.evidence}</p>
                <p className="mt-1"><Tx chainId="84532" hash={run.originalFailure.tx} /></p>
              </section>
              <section className="min-w-0">
                <h3 className="label">Results</h3>
                <dl className="mt-2 divide-y divide-line text-sm">
                  {Object.entries(run.results).map(([key, value]) => (
                    <div key={key} className="grid gap-1 py-3 sm:grid-cols-[200px_1fr]">
                      <dt className="text-muted">{resultLabel(key)}</dt>
                      <dd>{resultText(value)}</dd>
                    </div>
                  ))}
                </dl>
                <h3 className="label mt-6">Messages</h3>
                <ul className="mt-2 space-y-3 text-sm">
                  {run.messages.map((message) => (
                    <li key={message.messageId}>
                      <Link href={`/app/messages/${message.messageId}`} className="text-periwinkle hover:underline">
                        Nonce {message.nonce}: full timeline →
                      </Link>
                      <p className="mt-1 text-muted">
                        {message.checks.map((check) => check.outcome + (check.reason ? ` (${check.reason})` : "")).join(" → ")}
                      </p>
                      {message.note ? <p className="mt-1">{message.note}</p> : null}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </article>
        ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
