import { PageIntro } from "@/components/page-intro";
import { Live } from "@/components/live";
import Link from "next/link";
import { Badge, SiteFooter, SiteHeader, Tx } from "@/components/ui";
import { db } from "@/lib/db";
import { manifest } from "@/lib/deployment";
import { utc } from "@/lib/format";
import { RECOVER_SIGNATURE, type Report, diagnose } from "@/lib/mcp";
import type { Tone } from "@/lib/timeline";

export const dynamic = "force-dynamic";
export const metadata = { title: "Diagnostics" };

function tone(report: Report): Tone {
  if (report.confidence === "proven") return report.verdict === "HEALTHY" ? "ok" : "fail";
  return "wait";
}

function ReportCard({ title, report, children }: { title: string; report: Report | null; children?: React.ReactNode }) {
  return (
    <section aria-label={title} className="reveal rounded-xs border border-line bg-panel">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
        <h2 className="text-xl">{title}</h2>
        {report ? <Badge tone={tone(report)}>{`${report.verdict} · ${report.confidence.replaceAll("_", " ")}`}</Badge> : null}
      </header>
      <div className="space-y-4 p-6 text-sm leading-relaxed">
        {children}
        {report === null ? (
          <p>Reactive diagnostics are temporarily unavailable. Live contract reads on the overview remain separate.</p>
        ) : (
          <>
            <p className="text-body">{report.summary}</p>
            <ul className="divide-y divide-line rounded-xs border border-line">
              {report.findings.map((finding, index) => (
                <li key={`${finding.stage}-${index}`} className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_1fr]">
                  <span className="font-mono text-[12px] uppercase text-muted">
                    {finding.stage} · {finding.verdict}
                  </span>
                  <span>{finding.summary}</span>
                </li>
              ))}
            </ul>
            {report.limits.length > 0 ? <p className="text-muted">Limits: {report.limits.join(" ")}</p> : null}
            <p className="text-[13px] text-muted">From Reactive MCP (mcp.rnk.dev), fetched {utc(report.fetchedAt)}.</p>
          </>
        )}
      </div>
    </section>
  );
}

export default async function Diagnostics() {
  const [latest] = await db()<{ tx_hash: string; message_id: string }[]>`
    SELECT tx_hash, message_id FROM chain_logs WHERE event_name = 'CallbackRequested' ORDER BY block_time DESC LIMIT 1`;
  const [health, trace] = await Promise.all([
    diagnose("get_rc_health", { rc: manifest.reactive }),
    latest === undefined ? Promise.resolve(null) : diagnose("trace_reactive_tx", { txHash: latest.tx_hash, functionSignature: RECOVER_SIGNATURE }),
  ]);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          eyebrow="Reactive MCP · read-only"
          title="Diagnostics"
          intro="Independent checks from Reactive's own diagnostic server. They advise; they never authorize or trigger recovery."
          aside={<Live />}
        />
        <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-10 sm:px-6">
        <ReportCard title="Reactive contract health" report={health} />
        {latest ? (
          <ReportCard title="Latest reaction trace" report={trace}>
            <p className="flex flex-wrap items-center gap-x-3">
              Reaction <Tx chainId="5318007" hash={latest.tx_hash} /> for{" "}
              <Link href={`/app/messages/${latest.message_id}`} className="text-periwinkle hover:underline">
                this message
              </Link>
            </p>
            <p className="text-muted">
              Reactive does not post callback results back on this network, so MCP cannot prove delivery from Reactive&apos;s side. Reprise reads it from the
              executor&apos;s own AttemptResult events on Base, shown in the message timeline.
            </p>
          </ReportCard>
        ) : null}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
