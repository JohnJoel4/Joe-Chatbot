import { json } from "@/lib/server/http";
import { sql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** Public liveness/readiness probe. Reveals no configuration details. */
export async function GET() {
  const started = Date.now();
  try {
    await sql`select 1`;
    return json({ status: "ok", db: "ok", dbLatencyMs: Date.now() - started });
  } catch {
    return json({ status: "degraded", db: "unreachable" }, { status: 503 });
  }
}
