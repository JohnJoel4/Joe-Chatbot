import "server-only";
import { sql } from "../db";
import { errors } from "../http";

export interface ConversationSummary {
  id: string;
  title: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
  snippet?: string | null;
}

export interface MessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider: string | null;
  model: string | null;
  status: "complete" | "streaming" | "stopped" | "error";
  error: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number | null;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  systemPrompt: string;
  temperature: number | null;
  messages: MessageDto[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function toSummary(r: any): ConversationSummary {
  return {
    id: r.id,
    title: r.title,
    archived: r.archived,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    lastMessageAt: new Date(r.last_message_at).toISOString(),
    snippet: r.snippet ?? null,
  };
}

export function toMessage(r: any): MessageDto {
  return {
    id: r.id,
    role: r.role,
    content: r.content,
    provider: r.provider,
    model: r.model,
    status: r.status,
    error: r.error,
    inputTokens: r.input_tokens,
    outputTokens: r.output_tokens,
    latencyMs: r.latency_ms,
    createdAt: new Date(r.created_at).toISOString(),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function escapeLike(q: string) {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listConversations(
  userId: string,
  opts: { q?: string; archived?: boolean; limit?: number } = {},
): Promise<ConversationSummary[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const archived = opts.archived ?? false;
  if (opts.q && opts.q.trim()) {
    const pattern = `%${escapeLike(opts.q.trim())}%`;
    const rows = await sql`
      select c.*, (
        select substring(m.content from greatest(1, position(lower(${opts.q.trim()}) in lower(m.content)) - 40) for 140)
        from app.messages m
        where m.conversation_id = c.id and m.content ilike ${pattern}
        order by m.seq desc limit 1
      ) as snippet
      from app.conversations c
      where c.user_id = ${userId} and c.archived = ${archived}
        and (c.title ilike ${pattern} or exists (
          select 1 from app.messages m where m.conversation_id = c.id and m.content ilike ${pattern}
        ))
      order by c.last_message_at desc
      limit ${limit}
    `;
    return rows.map(toSummary);
  }
  const rows = await sql`
    select * from app.conversations
    where user_id = ${userId} and archived = ${archived}
    order by last_message_at desc limit ${limit}
  `;
  return rows.map(toSummary);
}

export async function createConversation(userId: string, title = "New chat"): Promise<ConversationSummary> {
  const [row] = await sql`insert into app.conversations (user_id, title) values (${userId}, ${title}) returning *`;
  return toSummary(row);
}

/** Loads a conversation, enforcing ownership. Returns 404 for other users' conversations. */
export async function getOwnedConversation(userId: string, id: string) {
  const [row] = await sql`select * from app.conversations where id = ${id} and user_id = ${userId}`;
  if (!row) throw errors.notFound("Conversation not found.");
  return row;
}

export async function getConversationDetail(userId: string, id: string): Promise<ConversationDetail> {
  const conv = await getOwnedConversation(userId, id);
  const messages = await sql`select * from app.messages where conversation_id = ${id} and user_id = ${userId} order by seq`;
  return {
    ...toSummary(conv),
    systemPrompt: conv.system_prompt,
    temperature: conv.temperature,
    messages: messages.map(toMessage),
  };
}

export async function updateConversation(
  userId: string,
  id: string,
  patch: { title?: string; archived?: boolean; systemPrompt?: string; temperature?: number | null },
): Promise<ConversationSummary> {
  await getOwnedConversation(userId, id);
  const [row] = await sql`
    update app.conversations set
      title = coalesce(${patch.title ?? null}, title),
      title_generated = case when ${patch.title ?? null}::text is null then title_generated else true end,
      archived = coalesce(${patch.archived ?? null}, archived),
      system_prompt = coalesce(${patch.systemPrompt ?? null}, system_prompt),
      temperature = case when ${patch.temperature === undefined} then temperature else ${patch.temperature ?? null}::real end,
      updated_at = now()
    where id = ${id} and user_id = ${userId}
    returning *
  `;
  return toSummary(row);
}

export async function deleteConversation(userId: string, id: string): Promise<void> {
  const rows = await sql`delete from app.conversations where id = ${id} and user_id = ${userId} returning id`;
  if (!rows.length) throw errors.notFound("Conversation not found.");
}

export function conversationToMarkdown(detail: ConversationDetail): string {
  const lines = [`# ${detail.title}`, "", `_Exported from JoeChatbot on ${new Date().toISOString()}_`, ""];
  if (detail.systemPrompt) lines.push(`> **System prompt:** ${detail.systemPrompt}`, "");
  for (const m of detail.messages) {
    const who = m.role === "user" ? "You" : `Assistant (${m.provider ?? "?"} · ${m.model ?? "?"})`;
    lines.push(`## ${who}`, `<sub>${m.createdAt}${m.status !== "complete" ? ` · ${m.status}` : ""}</sub>`, "", m.content || (m.error ? `_Error: ${m.error}_` : ""), "");
  }
  return lines.join("\n");
}
