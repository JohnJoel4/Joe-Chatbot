import { errors, json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { memoryPatchSchema, uuidParam } from "@/lib/server/schemas";
import { deleteMemory, updateMemory } from "@/lib/server/services/memories";

type Ctx = { params: Promise<{ id: string }> };

async function idFrom(ctx: Ctx) {
  const parsed = uuidParam.safeParse((await ctx.params).id);
  if (!parsed.success) throw errors.notFound("Memory not found.");
  return parsed.data;
}

export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  const id = await idFrom(ctx);
  return json({ memory: await updateMemory(user.id, id, await readJson(req, memoryPatchSchema)) });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  await deleteMemory(user.id, await idFrom(ctx));
  return json({ ok: true });
});
