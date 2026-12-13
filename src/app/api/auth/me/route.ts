import { json, route } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { getPreferences } from "@/lib/server/services/preferences";

export const GET = route(async (req) => {
  const session = await getSessionUser(req);
  if (!session) return json({ user: null, preferences: null });
  return json({ user: session.user, preferences: await getPreferences(session.user.id) });
});
