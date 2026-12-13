import { errors, json, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { enforceLimit, LIMITS } from "@/lib/server/ratelimit";
import { revalidateCredential } from "@/lib/server/services/credentials";
import { isProviderId } from "@/lib/providers/registry";

type Ctx = { params: Promise<{ provider: string }> };

/** Re-checks a stored key and refreshes its model list. */
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  const { provider } = await ctx.params;
  if (!isProviderId(provider)) throw errors.notFound("Unknown provider.");
  await enforceLimit(LIMITS.keyValidate, user.id);
  return json({ provider: await revalidateCredential(user.id, provider) });
});
