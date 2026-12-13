import { errors, json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { conversationPatchSchema, uuidParam } from "@/lib/server/schemas";
import { deleteConversation, getConversationDetail, updateConversation } from "@/lib/server/services/conversations";

type Ctx = { params: Promise<{ id: string }> };

async function idFrom(ctx: Ctx) {
  const { id } = await ctx.params;
  const parsed = uuidParam.safeParse(id);
  if (!parsed.success) throw errors.notFound("Conversation not found.");
  return parsed.data;
}

export const GET = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  return json({ conversation: await getConversationDetail(user.id, await idFrom(ctx)) });
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  const id = await idFrom(ctx);
  const patch = await readJson(req, conversationPatchSchema);
  return json({ conversation: await updateConversation(user.id, id, patch) });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  await deleteConversation(user.id, await idFrom(ctx));
  return json({ ok: true });
});
