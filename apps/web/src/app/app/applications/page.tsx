import Link from "next/link";
import { PageIntro } from "@/components/page-intro";
import { ButtonLink, SiteFooter, SiteHeader } from "@/components/ui";
import { WalletButton } from "@/components/wallet-button";
import { demoScope, listApplications } from "@/lib/applications";
import { short } from "@/lib/chains";
import { db } from "@/lib/db";
import { utc } from "@/lib/format";
import { listMessages } from "@/lib/messages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Applications" };

export default async function Applications() {
  const sql = db();
  const [applications, messages] = await Promise.all([listApplications(sql, 100), listMessages(sql, 500)]);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          title="Applications"
          intro="Every application Reprise protects, found on chain. Each one runs its own contracts, owned by its operator."
          aside={<WalletButton />}
        >
          <div className="mt-8">
            <ButtonLink href="/app/applications/new" variant="primary">
              Set up recovery →
            </ButtonLink>
          </div>
        </PageIntro>
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
          <ul className="grid gap-4 md:grid-cols-2">
            {applications.map((application) => {
              const own = messages.filter((message) => message.registry === application.registry);
              return (
                <li key={application.registry} className="reveal rounded-xs border border-line bg-panel transition-colors hover:border-periwinkle/60">
                  <Link href={`/app/applications/${application.registry}`} className="block p-5">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-lg font-bold text-ink">{application.registry === demoScope.registry ? "Reprise demo" : `Application ${short(application.receiver)}`}</span>
                      <span className="text-[13px] text-muted">Since {utc(application.registeredAt)}</span>
                    </span>
                    <span className="mt-4 grid grid-cols-3 gap-3 text-sm">
                      {[
                        ["Messages", own.length],
                        ["Recovered", own.filter((message) => message.deliveredBy === "reprise").length],
                        ["Open", own.filter((message) => message.deliveredBy === null).length],
                      ].map(([label, value]) => (
                        <span key={label}>
                          <span className="label block">{label}</span>
                          <span className="mt-1 block font-mono text-xl text-ink">{value}</span>
                        </span>
                      ))}
                    </span>
                    <span className="mt-4 block font-mono text-[12px] text-muted">
                      {short(application.sender)} on Ethereum Sepolia → {short(application.receiver)} on Base Sepolia
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
