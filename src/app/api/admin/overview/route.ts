import { json, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";
import { adminOverview } from "@/lib/server/services/admin";

export const GET = route(async (req) => {
  await requireAdmin(req);
  return json(await adminOverview());
});
