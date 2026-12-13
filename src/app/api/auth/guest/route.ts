import { json, route, clientIp } from "@/lib/server/http";
import { enforceLimit, LIMITS } from "@/lib/server/ratelimit";
import { createGuestUser, createSession, getSessionUser, sessionCookie, toAuthUser } from "@/lib/server/auth";

/** Starts a guest session. Idempotent: an existing session is returned unchanged. */
export const POST = route(async (req) => {
  const existing = await getSessionUser(req);
  if (existing) return json({ user: existing.user });
  await enforceLimit(LIMITS.guest, clientIp(req));
  const row = await createGuestUser();
  const token = await createSession(row.id, req);
  return json({ user: toAuthUser(row) }, { status: 201, headers: { "Set-Cookie": sessionCookie(token) } });
});
