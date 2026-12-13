import { errors, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { chatSchema } from "@/lib/server/schemas";
import { enforceLimit, LIMITS } from "@/lib/server/ratelimit";
import { runChat, type ChatEvent } from "@/lib/server/services/chat";
import { isProviderId } from "@/lib/providers/registry";
import { logger } from "@/lib/server/logger";

export const maxDuration = 300;

/**
 * Streams a chat turn as newline-delimited JSON events (see ChatEvent).
 * Aborting the HTTP request stops generation and keeps the partial reply.
 */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  await enforceLimit(user.isGuest ? LIMITS.chatGuest : LIMITS.chat, user.id);
  const body = await readJson(req, chatSchema);
  if (!isProviderId(body.provider)) throw errors.badRequest("Unknown provider.");

  const controller = new AbortController();
  req.signal.addEventListener("abort", () => controller.abort());

  const events = runChat(
    { userId: user.id, conversationId: body.conversationId, provider: body.provider, model: body.model, mode: body.mode, content: body.content, messageId: body.messageId },
    controller.signal,
  );
  // Run setup (ownership checks, key lookup, persistence) before streaming so errors return proper status codes.
  const first = await events.next();
  const encoder = new TextEncoder();
  const encode = (e: ChatEvent) => encoder.encode(`${JSON.stringify(e)}\n`);

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      if (!first.done) c.enqueue(encode(first.value));
    },
    async pull(c) {
      try {
        const { value, done } = await events.next();
        if (done) c.close();
        else c.enqueue(encode(value));
      } catch (err) {
        logger.error("chat_stream_error", { error: err instanceof Error ? err.message : String(err) });
        c.error(err);
      }
    },
    async cancel() {
      controller.abort();
      // Drain so the generator persists the partial reply as "stopped".
      try {
        while (!(await events.next()).done) {
          /* drain */
        }
      } catch {
        /* ignore */
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
});
