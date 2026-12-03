import Link from "next/link";
import { chainNames } from "@/lib/chains";
import { ago } from "@/lib/format";
import { type StoredEvent, describe } from "@/lib/timeline";
import { Badge } from "./ui";

/** Activity lists the latest events across the three chains, newest first. */
export function Activity({ events }: { events: (StoredEvent & { messageId: string | null })[] }) {
  if (events.length === 0) return <p className="p-5 text-sm text-muted">No activity indexed yet.</p>;
  const now = new Date();
  return (
    <ol className="divide-y divide-line">
      {events.map((event) => {
        const entry = describe(event);
        const body = (
          <>
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={entry.tone}>{chainNames[event.chainId]}</Badge>
              <span className="text-sm text-ink">{entry.title}</span>
            </span>
            <time dateTime={event.blockTime.toISOString()} className="shrink-0 font-mono text-[12px] text-muted">
              {ago(event.blockTime, now)}
            </time>
          </>
        );
        return (
          <li key={`${event.chainId}-${event.txHash}-${event.logIndex}`}>
            {event.messageId ? (
              <Link href={`/app/messages/${event.messageId}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-raised">
                {body}
              </Link>
            ) : (
              <div className="flex items-center justify-between gap-3 px-5 py-3">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
