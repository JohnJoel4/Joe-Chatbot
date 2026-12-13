import { json, readJson, route, ipHash, clientIp } from "@/lib/server/http";
import { registerSchema } from "@/lib/server/schemas";
import { enforceLimit, LIMITS } from "@/lib/server/ratelimit";
import { createSession, getSessionUser, sessionCookie } from "@/lib/server/auth";
import { registerUser } from "@/lib/server/services/users";
import { sql } from "@/lib/server/db";

export const POST = route(async (req) => {
  await enforceLimit(LIMITS.register, clientIp(req));
  const body = await readJson(req, registerSchema);
  const current = await getSessionUser(req);
  const user = await registerUser(body, current?.user ?? null, ipHash(req));
  // Rotate the session on privilege change: drop the guest session and issue a new one.
  if (current) await sql`delete from app.sessions where id = ${current.sessionId}`;
  const token = await createSession(user.id, req);
  return json({ user }, { status: 201, headers: { "Set-Cookie": sessionCookie(token) } });
});
