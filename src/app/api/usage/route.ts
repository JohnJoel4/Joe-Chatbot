import { json, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { usageSummary } from "@/lib/server/services/usage";
import { PRICING_AS_OF } from "@/lib/providers/catalog";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  const days = Number(new URL(req.url).searchParams.get("days") ?? 30);
  const range = [7, 30, 90].includes(days) ? days : 30;
  return json({ usage: await usageSummary(user.id, range), pricingAsOf: PRICING_AS_OF });
});
