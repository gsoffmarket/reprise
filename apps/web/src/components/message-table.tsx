import Link from "next/link";
import { copy } from "@/copy";
import { short } from "@/lib/chains";
import { utc } from "@/lib/format";
import type { MessageSummary } from "@/lib/messages";
import { recoveryStatuses } from "@reprise/shared";
import { Badge } from "./ui";

function state(message: MessageSummary) {
  if (message.deliveredBy === "reprise") return <Badge tone="ok">Delivered by Reprise</Badge>;
  if (message.deliveredBy === "external") return <Badge tone="ok">Delivered externally</Badge>;
  const status = message.lastStatus === null ? "ENROLLED" : (recoveryStatuses[message.lastStatus] ?? "UNKNOWN");
  const tone = status.startsWith("WAIT") || status === "REQUESTED" ? "wait" : status === "ENROLLED" ? "neutral" : "fail";
  return <Badge tone={tone}>{status.toLowerCase().replaceAll("_", " ")}</Badge>;
}

/** MessageTable lists enrolled messages; on narrow screens it scrolls horizontally inside its frame. */
export function MessageTable({ messages }: { messages: MessageSummary[] }) {
  if (messages.length === 0) return <p className="rounded-xs border border-line bg-panel p-6">{copy.overview.empty}</p>;
  const c = copy.messages.columns;
  return (
    <div className="overflow-x-auto rounded-xs border border-line">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead className="bg-panel">
          <tr>
            {[c.message, c.nonce, c.sent, c.state].map((heading) => (
              <th key={heading} scope="col" className="label px-4 py-3 font-normal">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {messages.map((message) => (
            <tr key={message.messageId} className="border-t border-line hover:bg-panel">
              <td className="px-4 py-3">
                <Link href={`/app/messages/${message.messageId}`} className="font-mono text-periwinkle hover:underline" title={message.messageId}>
                  {short(message.messageId)}
                </Link>
              </td>
              <td className="px-4 py-3 font-mono">{message.nonce}</td>
              <td className="px-4 py-3 font-mono text-muted">{utc(message.sentAt)}</td>
              <td className="px-4 py-3">{state(message)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
