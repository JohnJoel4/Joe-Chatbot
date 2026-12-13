import "server-only";
import { sql } from "../db";
import { errors } from "../http";

export interface MemoryDto {
  id: string;
  content: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

const MAX_MEMORIES = 50;

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
const toDto = (r: any): MemoryDto => ({
  id: r.id,
  content: r.content,
  enabled: r.enabled,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

export async function listMemories(userId: string): Promise<MemoryDto[]> {
  const rows = await sql`select * from app.user_memories where user_id = ${userId} order by created_at`;
  return rows.map(toDto);
}

export async function addMemory(userId: string, content: string): Promise<MemoryDto> {
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from app.user_memories where user_id = ${userId}`;
  if (count >= MAX_MEMORIES) throw errors.badRequest(`You can save up to ${MAX_MEMORIES} memories.`);
  const [row] = await sql`insert into app.user_memories (user_id, content) values (${userId}, ${content}) returning *`;
  return toDto(row);
}

export async function updateMemory(userId: string, id: string, patch: { content?: string; enabled?: boolean }): Promise<MemoryDto> {
  const [row] = await sql`
    update app.user_memories set
      content = coalesce(${patch.content ?? null}, content),
      enabled = coalesce(${patch.enabled ?? null}, enabled),
      updated_at = now()
    where id = ${id} and user_id = ${userId} returning *
  `;
  if (!row) throw errors.notFound("Memory not found.");
  return toDto(row);
}

export async function deleteMemory(userId: string, id: string): Promise<void> {
  const rows = await sql`delete from app.user_memories where id = ${id} and user_id = ${userId} returning id`;
  if (!rows.length) throw errors.notFound("Memory not found.");
}

export async function activeMemoryText(userId: string): Promise<string[]> {
  const rows = await sql<{ content: string }[]>`
    select m.content from app.user_memories m
    join app.user_preferences p on p.user_id = m.user_id
    where m.user_id = ${userId} and m.enabled and p.memory_enabled
    order by m.created_at
  `;
  return rows.map((r) => r.content);
}
