import { errors, json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { preferencesSchema } from "@/lib/server/schemas";
import { getPreferences, updatePreferences } from "@/lib/server/services/preferences";
import { isProviderId } from "@/lib/providers/registry";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return json({ preferences: await getPreferences(user.id) });
});

export const PATCH = route(async (req) => {
  const user = await requireUser(req);
  const patch = await readJson(req, preferencesSchema);
  if (patch.defaultProvider && !isProviderId(patch.defaultProvider)) throw errors.badRequest("Unknown provider.");
  return json({ preferences: await updatePreferences(user.id, patch) });
});
