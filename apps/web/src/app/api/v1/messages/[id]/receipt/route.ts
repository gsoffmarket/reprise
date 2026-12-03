import { applicationOf } from "@/lib/applications";
import { db } from "@/lib/db";
import { messageEvents } from "@/lib/messages";
import { receipt } from "@/lib/receipt";

const messageIdPattern = /^0x[0-9a-fA-F]{64}$/;

function problem(status: number, code: string, detail: string) {
  return Response.json({ type: "about:blank", title: code, status, code, detail }, { status, headers: { "content-type": "application/problem+json" } });
}

/** GET returns a message's recovery receipt as a JSON download. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!messageIdPattern.test(id)) return problem(400, "invalid_message_id", "A message id is 0x followed by 64 hex characters.");
  const [application, events] = await Promise.all([applicationOf(db(), id), messageEvents(db(), id)]);
  if (application === null || events === null) return problem(404, "message_not_found", "No enrolled message has this id.");
  return new Response(JSON.stringify(receipt(id, application, events, new Date()), null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="reprise-receipt-${id.slice(0, 10)}.json"`,
    },
  });
}
