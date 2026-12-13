import { json, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";
import { adminListUsers } from "@/lib/server/services/admin";

export const GET = route(async (req) => {
  await requireAdmin(req);
  const q = new URL(req.url).searchParams.get("q")?.slice(0, 200) || undefined;
  return json({ users: await adminListUsers(q) });
});
