import { json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { profileSchema } from "@/lib/server/schemas";
import { updateProfile } from "@/lib/server/services/users";

export const PATCH = route(async (req) => {
  const user = await requireUser(req, { allowGuest: false });
  const { displayName } = await readJson(req, profileSchema);
  return json({ user: await updateProfile(user.id, displayName) });
});
