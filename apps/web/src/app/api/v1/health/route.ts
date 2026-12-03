import { db } from "@/lib/db";
import { chainHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

/** GET reports indexer lag per chain. 503 when the read model cannot be reached. */
export async function GET() {
  try {
    const chains = await chainHealth(db());
    return Response.json({ data: { chains, commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null }, meta: { asOf: new Date().toISOString() } });
  } catch {
    return Response.json(
      { type: "about:blank", title: "read_model_unavailable", status: 503, code: "read_model_unavailable", detail: "The read model could not be reached." },
      { status: 503, headers: { "content-type": "application/problem+json" } },
    );
  }
}
