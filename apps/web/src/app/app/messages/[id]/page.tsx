import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { copy } from "@/copy";
import { chainNames } from "@/lib/chains";
import { db } from "@/lib/db";
import { utc } from "@/lib/format";
import { messageEvents } from "@/lib/messages";
import { view } from "@/lib/timeline";

export const dynamic = "force-dynamic";

const messageIdPattern = /^0x[0-9a-fA-F]{64}$/;

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!messageIdPattern.test(id)) notFound();
  const events = await messageEvents(db(), id);
  if (events === null) notFound();
  const message = view(events);
  const state = copy.states[message.protocolState];
  const tone = message.protocolState === "DELIVERED" ? "ok" : message.protocolState === "FAILURE_REPORTED" ? "fail" : "wait";

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
        <Link href="/app/messages" className="label hover:text-ink">
          {copy.messages.title}
        </Link>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] tracking-[-0.02em]">Message</h1>
          <Badge tone={tone}>{state}</Badge>
          {message.schedulerState ? <Badge tone="info">{message.schedulerState.toLowerCase().replaceAll("_", " ")}</Badge> : null}
        </div>
        <p className="mt-2 break-all font-mono text-[13px] text-muted">{id}</p>

        <dl className="mt-8 divide-y divide-line rounded-xs border border-line bg-panel">
          {[
            [copy.message.causeLabel, message.cause],
            [copy.message.decisionLabel, message.decision],
            [copy.message.actionLabel, message.action],
          ].map(([term, text]) => (
            <div key={term} className="grid gap-2 px-5 py-4 sm:grid-cols-[120px_1fr] sm:gap-6">
              <dt className="label pt-0.5">{term}</dt>
              <dd className="leading-relaxed">{text}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm text-muted">
          <span>Checks on Base: <span className="font-mono text-body">{message.checks}</span></span>
          <span>Execution attempts: <span className="font-mono text-body">{message.attempts}</span></span>
          <a href={`/api/v1/messages/${id}/receipt`} className="text-periwinkle underline-offset-4 hover:underline">
            {copy.message.receipt}
          </a>
        </div>

        <h2 className="mt-12 text-xl">{copy.message.timeline}</h2>
        <p className="mt-2 max-w-[72ch] text-[13px] text-muted">{copy.message.timelineNote}</p>
        <ol className="mt-6 border-l border-line">
          {message.timeline.map((entry) => (
            <li key={`${entry.chainId}-${entry.txHash}-${entry.logIndex}`} className="relative pb-6 pl-6">
              <span aria-hidden="true" className="absolute -left-[5px] top-1.5 size-[9px] rounded-full border border-line bg-canvas" />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Badge tone={entry.tone}>{chainNames[entry.chainId]}</Badge>
                <span className="font-medium text-ink">{entry.title}</span>
              </div>
              {entry.detail ? <p className="mt-1 text-sm">{entry.detail}</p> : null}
              <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
                <time dateTime={entry.blockTime.toISOString()}>{utc(entry.blockTime)}</time>
                <Tx chainId={entry.chainId} hash={entry.txHash} />
              </p>
            </li>
          ))}
        </ol>
      </main>
      <SiteFooter />
    </>
  );
}
