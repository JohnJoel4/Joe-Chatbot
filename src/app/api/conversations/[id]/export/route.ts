import { errors, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { uuidParam } from "@/lib/server/schemas";
import { conversationToMarkdown, getConversationDetail } from "@/lib/server/services/conversations";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  const parsed = uuidParam.safeParse((await ctx.params).id);
  if (!parsed.success) throw errors.notFound("Conversation not found.");
  const detail = await getConversationDetail(user.id, parsed.data);
  const format = new URL(req.url).searchParams.get("format") === "json" ? "json" : "md";
  const safeTitle = detail.title.replace(/[^A-Za-z0-9 _-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "conversation";
  const body = format === "json" ? JSON.stringify(detail, null, 2) : conversationToMarkdown(detail);
  return new Response(body, {
    headers: {
      "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeTitle}.${format}"`,
      "Cache-Control": "no-store",
    },
  });
});
