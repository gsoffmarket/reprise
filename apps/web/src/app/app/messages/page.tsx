import { PageIntro } from "@/components/page-intro";
import { Live } from "@/components/live";
import Link from "next/link";
import { MessageTable } from "@/components/message-table";
import { SiteFooter, SiteHeader } from "@/components/ui";
import { copy } from "@/copy";
import { db } from "@/lib/db";
import { type MessageSummary, listMessages } from "@/lib/messages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Messages" };

const views = {
  all: () => true,
  recovered: (message: MessageSummary) => message.deliveredBy === "reprise",
  external: (message: MessageSummary) => message.deliveredBy === "external",
  open: (message: MessageSummary) => message.deliveredBy === null,
} as const;

type View = keyof typeof views;

export default async function Messages({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const requested = (await searchParams).view;
  const current: View = requested !== undefined && requested in views ? (requested as View) : "all";
  const messages = await listMessages(db(), 200);
  const shown = messages.filter(views[current]);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro title={copy.messages.title} intro={copy.messages.intro} aside={<Live />}>
        <nav aria-label="Filter messages" className="mt-8 flex flex-wrap gap-2">
          {(Object.keys(views) as View[]).map((view) => {
            const count = messages.filter(views[view]).length;
            const active = view === current;
            return (
              <Link
                key={view}
                href={view === "all" ? "/app/messages" : `/app/messages?view=${view}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-9 items-center gap-2 rounded-xs border px-3 text-sm ${
                  active ? "border-periwinkle bg-raised text-ink" : "border-line text-body hover:bg-panel"
                }`}
              >
                {copy.messages.views[view]}
                <span className="font-mono text-[12px] text-muted">{count}</span>
              </Link>
            );
          })}
        </nav>
        </PageIntro>
        <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
          <MessageTable messages={shown} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
