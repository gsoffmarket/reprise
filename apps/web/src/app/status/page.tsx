import { Live } from "@/components/live";
import { Page, Section } from "@/components/prose";
import { Badge } from "@/components/ui";
import { db } from "@/lib/db";
import { utc } from "@/lib/format";
import { chainHealth } from "@/lib/health";

export const dynamic = "force-dynamic";
export const metadata = { title: "Status" };

// Indexed data older than this is labelled stale (PRD §5.2).
const STALE_SECONDS = 60;

export default async function Status() {
  const chains = await chainHealth(db());
  const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local";
  return (
    <Page aside={<Live />} title="Status" intro="Live probes of the read model. Recovery itself runs on-chain and does not depend on anything on this page.">
      <Section title="Indexer">
        <ul className="divide-y divide-line rounded-xs border border-line">
          {chains.map((chain) => {
            const stale = chain.behindSeconds === null || chain.behindSeconds > STALE_SECONDS;
            return (
              <li key={chain.chainId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>{chain.name}</span>
                <span className="flex flex-wrap items-center gap-3 text-muted">
                  {chain.behindBlocks === null ? "head unavailable" : `${chain.behindBlocks} blocks behind (about ${chain.behindSeconds} s)`}
                  <Badge tone={stale ? "wait" : "ok"}>{stale ? "stale" : "fresh"}</Badge>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-[13px] text-muted">
          Cursor last advanced: {chains.map((chain) => `${chain.name} ${chain.updatedAt ? utc(chain.updatedAt) : "never"}`).join(" · ")}
        </p>
      </Section>
      <Section title="Build">
        <p className="font-mono text-sm">commit {commit}</p>
      </Section>
    </Page>
  );
}
