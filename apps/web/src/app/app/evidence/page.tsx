import Link from "next/link";
import { Badge, SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { copy } from "@/copy";
import { chainNames } from "@/lib/chains";
import { resultLabel, resultText, runs } from "@/lib/evidence";

export default function Evidence() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
        <h1 className="text-[32px] tracking-[-0.02em]">{copy.evidence.title}</h1>
        <p className="mt-2 max-w-[72ch] text-sm text-muted">{copy.evidence.intro}</p>
        {runs.map((run) => (
          <article key={run.slug} className="mt-8 rounded-xs border border-line bg-panel">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
              <h2 className="text-xl">{run.scenario}</h2>
              <Badge tone="ok">{run.date}</Badge>
            </header>
            <div className="grid gap-8 p-6 lg:grid-cols-2">
              <section>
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
              <section>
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
      </main>
      <SiteFooter />
    </>
  );
}
