import { json, readJson, route } from "@/lib/server/http";
import { clearSessionCookie, requireUser } from "@/lib/server/auth";
import { deleteAccountSchema } from "@/lib/server/schemas";
import { deleteAccount } from "@/lib/server/services/users";

/** Permanently deletes the account and all associated data. Requires typing DELETE. */
export const DELETE = route(async (req) => {
  const user = await requireUser(req);
  await readJson(req, deleteAccountSchema);
  await deleteAccount(user.id);
  return json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
});
