import { MessageTable } from "@/components/message-table";
import { SiteFooter, SiteHeader } from "@/components/ui";
import { copy } from "@/copy";
import { db } from "@/lib/db";
import { listMessages } from "@/lib/messages";

export const dynamic = "force-dynamic";

export default async function Messages() {
  const messages = await listMessages(db(), 100);
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
        <h1 className="text-[32px] tracking-[-0.02em]">{copy.messages.title}</h1>
        <div className="mt-8">
          <MessageTable messages={messages} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
