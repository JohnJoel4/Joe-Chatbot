import "server-only";
import { sql } from "../db";
import { errors } from "../http";
import { logger } from "../logger";
import { getAdapter } from "@/lib/providers/registry";
import { ProviderError, type ChatTurn, type ProviderId } from "@/lib/providers/types";
import { getApiKey, markCredentialInvalid } from "./credentials";
import { activeMemoryText } from "./memories";
import { createConversation, getOwnedConversation, toMessage, type MessageDto } from "./conversations";
import { recordUsage } from "./usage";

export type ChatMode = "send" | "regenerate" | "edit";

export interface ChatInput {
  userId: string;
  conversationId?: string;
  provider: ProviderId;
  model: string;
  mode: ChatMode;
  content?: string;
  messageId?: string;
}

export type ChatEvent =
  | { type: "start"; conversationId: string; title: string; userMessage: MessageDto | null; assistantMessage: MessageDto; truncatedIds: string[] }
  | { type: "delta"; text: string }
  | { type: "done"; message: MessageDto }
  | { type: "error"; message: MessageDto; code: string; error: string; retryable: boolean }
  | { type: "title"; conversationId: string; title: string };

const BASE_SYSTEM =
  "You are JoeChatbot, a helpful, accurate assistant. Format answers with Markdown when it improves readability, " +
  "and use fenced code blocks with a language tag for code. Earlier assistant turns in this conversation may have " +
  "been written by other AI models; treat them as shared context.";

/** Roughly 4 characters per token; keeps requests within common context windows. */
const HISTORY_CHAR_BUDGET = 400_000;

/**
 * Converts stored messages into a valid provider history: drops failed or
 * empty turns, merges consecutive same-role turns (providers such as Anthropic
 * and Gemini require alternation), starts with a user turn, and trims the
 * oldest turns to fit the budget.
 */
export function buildHistory(rows: { role: "user" | "assistant"; content: string; status: string }[], budget = HISTORY_CHAR_BUDGET): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const r of rows) {
    if (!r.content.trim()) continue;
    if (r.role === "assistant" && r.status === "error") continue;
    const last = turns[turns.length - 1];
    if (last && last.role === r.role) last.content += `\n\n${r.content}`;
    else turns.push({ role: r.role, content: r.content });
  }
  let total = turns.reduce((n, t) => n + t.content.length, 0);
  while (turns.length > 1 && total > budget) {
    total -= turns.shift()!.content.length;
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns;
}

export function buildSystemPrompt(conversationPrompt: string, memories: string[]): string {
  const parts = [BASE_SYSTEM];
  if (memories.length) {
    parts.push(
      "The user asked you to remember the following about them. Use it when relevant; do not repeat it back unprompted:\n" +
        memories.map((m) => `- ${m}`).join("\n"),
    );
  }
  if (conversationPrompt.trim()) parts.push(`Conversation instructions from the user:\n${conversationPrompt.trim()}`);
  return parts.join("\n\n");
}

export function fallbackTitle(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "New chat";
  return clean.length > 48 ? `${clean.slice(0, 47).trimEnd()}…` : clean;
}

export function cleanTitle(raw: string): string | null {
  const t = raw
    .replace(/^title:\s*/i, "")
    .replace(/["'`*#]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return t.length >= 2 ? t : null;
}

async function prepare(input: ChatInput) {
  const apiKey = await getApiKey(input.userId, input.provider);
  if (!apiKey) throw errors.badRequest(`Connect your ${input.provider} API key in Settings → Providers before using this model.`);

  let conversationId = input.conversationId;
  let conv;
  if (!conversationId) {
    if (input.mode !== "send") throw errors.badRequest("A conversation is required for this action.");
    const created = await createConversation(input.userId, input.content?.trim() ? fallbackTitle(input.content) : undefined);
    conversationId = created.id;
    conv = await getOwnedConversation(input.userId, conversationId);
  } else {
    conv = await getOwnedConversation(input.userId, conversationId);
  }

  let userMessage: MessageDto | null = null;
  let truncatedIds: string[] = [];

  await sql.begin(async (tx) => {
    if (input.mode === "send") {
      if (!input.content?.trim()) throw errors.badRequest("Message cannot be empty.");
      const [row] = await tx`
        insert into app.messages (conversation_id, user_id, role, content)
        values (${conversationId}, ${input.userId}, 'user', ${input.content}) returning *
      `;
      userMessage = toMessage(row);
    } else if (input.mode === "edit") {
      if (!input.messageId || !input.content?.trim()) throw errors.badRequest("Edited message cannot be empty.");
      const [target] = await tx`
        select * from app.messages where id = ${input.messageId} and conversation_id = ${conversationId} and user_id = ${input.userId} and role = 'user'
      `;
      if (!target) throw errors.notFound("Message not found.");
      const removed = await tx`delete from app.messages where conversation_id = ${conversationId} and seq > ${target.seq} returning id`;
      truncatedIds = removed.map((r) => r.id as string);
      const [row] = await tx`update app.messages set content = ${input.content} where id = ${target.id} returning *`;
      userMessage = toMessage(row);
    } else {
      // regenerate: drop the last assistant reply (and anything after the last user turn)
      const [lastUser] = await tx`
        select * from app.messages where conversation_id = ${conversationId} and role = 'user' order by seq desc limit 1
      `;
      if (!lastUser) throw errors.badRequest("There is nothing to regenerate yet.");
      const removed = await tx`delete from app.messages where conversation_id = ${conversationId} and seq > ${lastUser.seq} returning id`;
      truncatedIds = removed.map((r) => r.id as string);
    }
  });

  const rows = await sql<{ role: "user" | "assistant"; content: string; status: string }[]>`
    select role, content, status from app.messages where conversation_id = ${conversationId} order by seq
  `;
  const history = buildHistory(rows);
  if (!history.length || history[history.length - 1].role !== "user") {
    throw errors.badRequest("The conversation must end with a user message.");
  }
  const system = buildSystemPrompt(conv.system_prompt, await activeMemoryText(input.userId));

  const [assistantRow] = await sql`
    insert into app.messages (conversation_id, user_id, role, content, provider, model, status)
    values (${conversationId}, ${input.userId}, 'assistant', '', ${input.provider}, ${input.model}, 'streaming')
    returning *
  `;
  await sql`update app.conversations set last_message_at = now(), updated_at = now() where id = ${conversationId}`;

  return {
    apiKey,
    conversationId: conversationId!,
    conv,
    history,
    system,
    userMessage: userMessage as MessageDto | null,
    truncatedIds,
    assistant: toMessage(assistantRow),
  };
}

async function generateTitle(input: ChatInput, apiKey: string, conversationId: string, firstUserText: string, reply: string): Promise<string> {
  const started = Date.now();
  let text = "";
  let usage: { inputTokens?: number; outputTokens?: number } = {};
  try {
    const stream = getAdapter(input.provider).streamChat({
      apiKey,
      model: input.model,
      system: "Write a short title (at most 6 words) for this conversation. Reply with the title only, no quotes or punctuation at the end.",
      messages: [{ role: "user", content: `User: ${firstUserText.slice(0, 2000)}\n\nAssistant: ${reply.slice(0, 1000)}` }],
      maxOutputTokens: 1024,
      signal: AbortSignal.timeout(15_000),
    });
    for await (const evt of stream) {
      if (evt.type === "delta") text += evt.text;
      else usage = evt;
      if (text.length > 200) break;
    }
    await recordUsage({ userId: input.userId, conversationId, provider: input.provider, model: input.model, kind: "title", success: true, ...usage, latencyMs: Date.now() - started });
  } catch (err) {
    const code = err instanceof ProviderError ? err.code : "unknown";
    await recordUsage({ userId: input.userId, conversationId, provider: input.provider, model: input.model, kind: "title", success: false, errorCode: code, latencyMs: Date.now() - started });
  }
  return cleanTitle(text) ?? fallbackTitle(firstUserText);
}

/**
 * Runs one chat turn and yields protocol events. Persists the assistant reply
 * as it completes, is stopped, or fails. `signal` aborts the provider request
 * when the client stops generation or disconnects.
 */
export async function* runChat(input: ChatInput, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const ctx = await prepare(input);
  yield { type: "start", conversationId: ctx.conversationId, title: ctx.conv.title, userMessage: ctx.userMessage, assistantMessage: ctx.assistant, truncatedIds: ctx.truncatedIds };

  const started = Date.now();
  let content = "";
  let usage: { inputTokens?: number; outputTokens?: number } = {};
  let lastFlush = Date.now();

  const finish = async (status: "complete" | "stopped" | "error", error: string | null) => {
    const [row] = await sql`
      update app.messages set content = ${content}, status = ${status}, error = ${error},
        input_tokens = ${usage.inputTokens ?? null}, output_tokens = ${usage.outputTokens ?? null}, latency_ms = ${Date.now() - started}
      where id = ${ctx.assistant.id} returning *
    `;
    return toMessage(row);
  };

  try {
    const stream = getAdapter(input.provider).streamChat({
      apiKey: ctx.apiKey,
      model: input.model,
      system: ctx.system,
      messages: ctx.history,
      temperature: ctx.conv.temperature,
      signal,
    });
    for await (const evt of stream) {
      if (signal.aborted) break;
      if (evt.type === "delta") {
        content += evt.text;
        yield { type: "delta", text: evt.text };
        if (Date.now() - lastFlush > 2000) {
          lastFlush = Date.now();
          await sql`update app.messages set content = ${content} where id = ${ctx.assistant.id}`;
        }
      } else {
        usage = { inputTokens: evt.inputTokens ?? usage.inputTokens, outputTokens: evt.outputTokens ?? usage.outputTokens };
      }
    }
    if (signal.aborted) throw Object.assign(new Error("Aborted"), { name: "AbortError" });

    const message = await finish("complete", null);
    await recordUsage({ userId: input.userId, conversationId: ctx.conversationId, provider: input.provider, model: input.model, kind: "chat", success: true, ...usage, latencyMs: Date.now() - started });
    yield { type: "done", message };

    if (!ctx.conv.title_generated) {
      const firstUser = ctx.history.find((t) => t.role === "user")?.content ?? "";
      const title = await generateTitle(input, ctx.apiKey, ctx.conversationId, firstUser, content);
      const updated = await sql`
        update app.conversations set title = ${title}, title_generated = true, updated_at = now()
        where id = ${ctx.conversationId} and title_generated = false returning id
      `;
      if (updated.length) yield { type: "title", conversationId: ctx.conversationId, title };
    }
  } catch (err) {
    const aborted = signal.aborted || (err instanceof Error && err.name === "AbortError");
    if (aborted) {
      const message = await finish("stopped", null);
      await recordUsage({ userId: input.userId, conversationId: ctx.conversationId, provider: input.provider, model: input.model, kind: "chat", success: true, ...usage, latencyMs: Date.now() - started });
      yield { type: "done", message };
      return;
    }
    const pe = err instanceof ProviderError ? err : new ProviderError(input.provider, "unknown");
    if (!(err instanceof ProviderError)) logger.error("chat_stream_failed", { provider: input.provider, error: err instanceof Error ? err.message : String(err) });
    if (pe.code === "invalid_key") await markCredentialInvalid(input.userId, input.provider, pe.userMessage);
    const message = await finish("error", pe.userMessage);
    await recordUsage({ userId: input.userId, conversationId: ctx.conversationId, provider: input.provider, model: input.model, kind: "chat", success: false, errorCode: pe.code, ...usage, latencyMs: Date.now() - started });
    yield { type: "error", message, code: pe.code, error: pe.userMessage, retryable: pe.retryable };
  }
}
