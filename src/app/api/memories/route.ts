import { json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { memorySchema } from "@/lib/server/schemas";
import { addMemory, listMemories } from "@/lib/server/services/memories";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return json({ memories: await listMemories(user.id) });
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  const { content } = await readJson(req, memorySchema);
  return json({ memory: await addMemory(user.id, content) }, { status: 201 });
});
