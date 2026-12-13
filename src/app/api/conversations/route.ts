import { json, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { createConversation, listConversations } from "@/lib/server/services/conversations";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 200);
  const archived = url.searchParams.get("archived") === "true";
  return json({ conversations: await listConversations(user.id, { q, archived }) });
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  return json({ conversation: await createConversation(user.id) }, { status: 201 });
});
