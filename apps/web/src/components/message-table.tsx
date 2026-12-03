import Link from "next/link";
import { recoveryStatuses } from "@reprise/shared";
import { copy } from "@/copy";
import { short } from "@/lib/chains";
import { duration, utc } from "@/lib/format";
import type { MessageSummary } from "@/lib/messages";
import type { Tone } from "@/lib/timeline";
import { Badge } from "./ui";

/** outcome is the one-line verdict for a message, with the detail that explains it. */
export function outcome(message: MessageSummary): { tone: Tone; label: string; detail: string } {
  if (message.deliveredBy === "reprise") {
    const gas = message.recoveryGas === null ? "" : `${message.recoveryGas.toLocaleString("en")} gas`;
    const reaction = message.reactionSeconds === null ? "" : `${duration(message.reactionSeconds)} after trigger`;
    return { tone: "ok", label: "Recovered by Reprise", detail: [gas, reaction].filter(Boolean).join(" · ") };
  }
  if (message.deliveredBy === "external") {
    return { tone: "ok", label: "Delivered externally", detail: "Reprise stood down; no second payout" };
  }
  const status = message.lastStatus === null ? "ENROLLED" : (recoveryStatuses[message.lastStatus] ?? "UNKNOWN");
  if (status === "NEEDS_REVIEW") return { tone: "fail", label: "Needs review", detail: `${message.checks} checks used` };
  if (status.startsWith("WAIT") || status === "REQUESTED" || status === "ENROLLED") {
    return { tone: "wait", label: "Waiting", detail: status.toLowerCase().replaceAll("_", " ") };
  }
  return { tone: "fail", label: status.toLowerCase().replaceAll("_", " "), detail: "" };
}

/** MessageTable lists enrolled messages; on narrow screens it scrolls inside its own frame. */
export function MessageTable({ messages, empty = copy.messages.empty }: { messages: MessageSummary[]; empty?: string }) {
  if (messages.length === 0) return <p className="rounded-xs border border-line bg-panel p-6 text-sm">{empty}</p>;
  const c = copy.messages.columns;
  return (
    <div className="reveal overflow-x-auto rounded-xs border border-line">
      <table className="w-full min-w-[760px] border-collapse text-left text-sm">
        <thead className="bg-panel">
          <tr>
            {[c.message, c.nonce, c.sent, c.state, c.detail].map((heading) => (
              <th key={heading} scope="col" className="label whitespace-nowrap px-4 py-3 font-normal">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {messages.map((message) => {
            const verdict = outcome(message);
            return (
              <tr key={message.messageId} className="border-t border-line hover:bg-panel">
                <td className="px-4 py-3">
                  <Link href={`/app/messages/${message.messageId}`} className="whitespace-nowrap font-mono text-periwinkle hover:underline" title={message.messageId}>
                    {short(message.messageId)}
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono">{message.nonce}</td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] text-muted">{utc(message.sentAt)}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <Badge tone={verdict.tone}>{verdict.label}</Badge>
                </td>
                <td className="px-4 py-3 text-muted">{verdict.detail}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
