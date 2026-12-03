import { PageIntro } from "@/components/page-intro";
import { Live } from "@/components/live";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageControls } from "@/components/message-controls";
import { Badge, SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { applicationOf } from "@/lib/applications";
import { copy } from "@/copy";
import { chainNames } from "@/lib/chains";
import { db } from "@/lib/db";
import { utc } from "@/lib/format";
import { messageEvents } from "@/lib/messages";
import { view } from "@/lib/timeline";

export const dynamic = "force-dynamic";
export const metadata = { title: "Message" };

const messageIdPattern = /^0x[0-9a-fA-F]{64}$/;

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!messageIdPattern.test(id)) notFound();
  const events = await messageEvents(db(), id);
  if (events === null) notFound();
  const message = view(events);
  const enrolled = events.find((event) => event.eventName === "PacketEnrolled");
  const application = message.delivery === null ? await applicationOf(db(), id) : null;
  const success = events.find((event) => event.eventName === "ExecutionAttempt" && event.args.success === true);
  const state = copy.states[message.protocolState];
  const tone = message.protocolState === "DELIVERED" ? "ok" : message.protocolState === "FAILURE_REPORTED" ? "fail" : "wait";

  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          eyebrow={`Messages · nonce ${enrolled ? String(enrolled.args.nonce) : "?"}`}
          title={message.delivery ? (message.delivery.actor === "reprise" ? "Recovered by Reprise" : "Delivered externally") : "Recovery in progress"}
          intro={<span className="break-all font-mono text-[13px]">{id}</span>}
          aside={message.delivery ? undefined : <Live />}
        >
          <dl className="mt-6 grid max-w-[760px] gap-px overflow-hidden rounded-xs border border-line bg-line sm:grid-cols-2">
            <div className="bg-panel p-4">
              <dt className="label">{copy.message.messageState}</dt>
              <dd className="mt-2">
                <Badge tone={tone}>{state}</Badge>
                <p className="mt-2 text-sm text-muted">{copy.message.messageStateNote}</p>
              </dd>
            </div>
            <div className="bg-panel p-4">
              <dt className="label">{copy.message.schedulerState}</dt>
              <dd className="mt-2">
                <Badge tone="info">{message.scheduler?.label ?? copy.message.notScheduled}</Badge>
                <p className="mt-2 text-sm text-muted">{copy.message.schedulerStateNote}</p>
              </dd>
            </div>
          </dl>
        </PageIntro>
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">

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

        {message.delivery === null && enrolled && application ? <MessageControls application={application} enrollment={enrolled} /> : null}

        <section aria-labelledby="facts" className="reveal mt-6 rounded-xs border border-line">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <h2 id="facts" className="text-base">
              Message facts
            </h2>
            <a href={`/api/v1/messages/${id}/receipt`} className="text-sm text-periwinkle underline-offset-4 hover:underline">
              {copy.message.receipt} ↓
            </a>
          </div>
          <dl className="grid text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Route", "Ethereum Sepolia (40161) → Base Sepolia (40245)"],
              ["Nonce", enrolled ? String(enrolled.args.nonce) : "unknown"],
              ["Gas the app sent", enrolled ? Number(enrolled.args.originalExecutionGas).toLocaleString("en") : "unknown"],
              ["Gas Reprise used", success ? Number(success.args.executionGas).toLocaleString("en") : "none: no Reprise execution"],
              ["Checks on Base", String(message.checks)],
              ["Execution attempts", String(message.attempts)],
            ].map(([term, value]) => (
              <div key={term} className="border-b border-line px-5 py-3 sm:border-r">
                <dt className="label">{term}</dt>
                <dd className="mt-1.5 text-ink">{value}</dd>
              </div>
            ))}
            {enrolled ? (
              <>
                <div className="border-b border-line px-5 py-3 sm:border-r">
                  <dt className="label">Source transaction</dt>
                  <dd className="mt-1.5">
                    <Tx chainId="11155111" hash={enrolled.txHash} />
                  </dd>
                </div>
                <div className="border-b border-line px-5 py-3">
                  <dt className="label">LayerZero Scan</dt>
                  <dd className="mt-1.5">
                    <a href={`https://testnet.layerzeroscan.com/tx/${enrolled.txHash}`} target="_blank" rel="noreferrer" className="text-periwinkle underline-offset-4 hover:underline">
                      Open on layerzeroscan ↗
                    </a>
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
          <p className="break-all px-5 py-3 font-mono text-[12px] text-muted">GUID {String(enrolled?.args.guid ?? "unknown")}</p>
        </section>

        <h2 className="mt-12 text-xl">{copy.message.timeline}</h2>
        <p className="mt-2 max-w-[72ch] text-[13px] text-muted">{copy.message.timelineNote}</p>
        <ol className="mt-6 border-l border-line">
          {message.timeline.map((entry) => (
            <li key={`${entry.chainId}-${entry.txHash}-${entry.logIndex}`} className="reveal relative pb-6 pl-6">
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
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
