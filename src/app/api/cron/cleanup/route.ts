import { timingSafeEqual } from "node:crypto";
import { errors, json, route } from "@/lib/server/http";
import { cleanupExpired } from "@/lib/server/services/admin";

/** Daily maintenance, invoked by Vercel Cron with `Authorization: Bearer $CRON_SECRET`. */
export const GET = route(async (req) => {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    throw errors.unauthorized("Unauthorized.");
  }
  await cleanupExpired();
  return json({ ok: true });
});
