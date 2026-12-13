import { json, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { listProviderStatus } from "@/lib/server/services/credentials";
import { PROVIDER_META } from "@/lib/providers/catalog";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  const providers = await listProviderStatus(user.id);
  return json({ providers: providers.map((p) => ({ ...p, meta: PROVIDER_META[p.provider] })) });
});
