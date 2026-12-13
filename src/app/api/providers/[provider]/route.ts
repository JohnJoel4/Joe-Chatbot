import { errors, json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { apiKeySchema } from "@/lib/server/schemas";
import { enforceLimit, LIMITS } from "@/lib/server/ratelimit";
import { deleteCredential, saveCredential } from "@/lib/server/services/credentials";
import { isProviderId } from "@/lib/providers/registry";

type Ctx = { params: Promise<{ provider: string }> };

/** Adds or replaces a key. The key is validated with the provider, encrypted, and never returned. */
export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  const { provider } = await ctx.params;
  if (!isProviderId(provider)) throw errors.notFound("Unknown provider.");
  await enforceLimit(LIMITS.keyValidate, user.id);
  const { apiKey } = await readJson(req, apiKeySchema);
  const status = await saveCredential(user.id, provider, apiKey);
  return json({ provider: status });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  const { provider } = await ctx.params;
  if (!isProviderId(provider)) throw errors.notFound("Unknown provider.");
  const removed = await deleteCredential(user.id, provider);
  if (!removed) throw errors.notFound("This provider is not connected.");
  return json({ ok: true });
});
