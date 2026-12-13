import { errors, json, readJson, route } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { passwordChangeSchema } from "@/lib/server/schemas";
import { changePassword } from "@/lib/server/services/users";

/** Changes the password and signs out every other session. */
export const POST = route(async (req) => {
  const session = await getSessionUser(req);
  if (!session) throw errors.unauthorized();
  if (session.user.isGuest) throw errors.forbidden("Guests do not have a password.");
  const body = await readJson(req, passwordChangeSchema);
  await changePassword(session.user.id, body.currentPassword, body.newPassword, session.sessionId);
  return json({ ok: true });
});
