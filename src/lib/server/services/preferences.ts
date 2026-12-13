import "server-only";
import { sql } from "../db";

export interface Preferences {
  theme: "system" | "light" | "dark";
  defaultProvider: string | null;
  defaultModel: string | null;
  memoryEnabled: boolean;
  sendOnEnter: boolean;
}

export async function getPreferences(userId: string): Promise<Preferences> {
  await sql`insert into app.user_preferences (user_id) values (${userId}) on conflict do nothing`;
  const [r] = await sql`select * from app.user_preferences where user_id = ${userId}`;
  return {
    theme: r.theme,
    defaultProvider: r.default_provider,
    defaultModel: r.default_model,
    memoryEnabled: r.memory_enabled,
    sendOnEnter: r.send_on_enter,
  };
}

export async function updatePreferences(userId: string, patch: Partial<Preferences>): Promise<Preferences> {
  await getPreferences(userId);
  await sql`
    update app.user_preferences set
      theme = coalesce(${patch.theme ?? null}, theme),
      default_provider = case when ${patch.defaultProvider === undefined} then default_provider else ${patch.defaultProvider ?? null}::text end,
      default_model = case when ${patch.defaultModel === undefined} then default_model else ${patch.defaultModel ?? null}::text end,
      memory_enabled = coalesce(${patch.memoryEnabled ?? null}, memory_enabled),
      send_on_enter = coalesce(${patch.sendOnEnter ?? null}, send_on_enter),
      updated_at = now()
    where user_id = ${userId}
  `;
  return getPreferences(userId);
}
