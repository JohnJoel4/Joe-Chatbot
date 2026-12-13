import { errors, json, readJson, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";
import { adminUserPatchSchema, uuidParam } from "@/lib/server/schemas";
import { adminUpdateUser } from "@/lib/server/services/admin";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const admin = await requireAdmin(req);
  const parsed = uuidParam.safeParse((await ctx.params).id);
  if (!parsed.success) throw errors.notFound("User not found.");
  return json({ user: await adminUpdateUser(admin.id, parsed.data, await readJson(req, adminUserPatchSchema)) });
});
