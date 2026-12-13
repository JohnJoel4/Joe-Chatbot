import "server-only";
import { sql } from "../db";
import { errors } from "../http";

/** Admin views expose aggregate metadata only: never API keys or message content. */
export async function adminOverview() {
  const [users] = await sql`
    select count(*) filter (where not is_guest)::int as registered,
           count(*) filter (where is_guest)::int as guests,
           count(*) filter (where status = 'suspended')::int as suspended,
           count(*) filter (where last_seen_at > now() - interval '24 hours')::int as active_24h
    from app.users
  `;
  const [activity] = await sql`
    select (select count(*)::int from app.conversations) as conversations,
           (select count(*)::int from app.messages) as messages,
           (select count(*)::int from app.messages where created_at > now() - interval '24 hours') as messages_24h
  `;
  const providers = await sql`
    select provider,
           count(*)::int as requests,
           count(*) filter (where not success)::int as failures,
           round(avg(latency_ms) filter (where success))::int as avg_latency_ms,
           coalesce(sum(input_tokens), 0)::bigint::float8 as input_tokens,
           coalesce(sum(output_tokens), 0)::bigint::float8 as output_tokens,
           coalesce(sum(estimated_cost_usd), 0)::float8 as estimated_cost_usd,
           max(created_at) filter (where success) as last_success_at,
           max(created_at) filter (where not success) as last_failure_at
    from app.usage_records where created_at > now() - interval '7 days'
    group by provider order by provider
  `;
  const errorCodes = await sql`
    select provider, error_code, count(*)::int as count
    from app.usage_records where not success and created_at > now() - interval '7 days'
    group by provider, error_code order by count desc limit 20
  `;
  const security = await sql`
    select event, count(*)::int as count from app.security_events
    where created_at > now() - interval '24 hours' group by event order by count desc
  `;
  const recentSecurity = await sql`
    select event, ip_hash, created_at, detail from app.security_events order by created_at desc limit 25
  `;
  const started = Date.now();
  await sql`select 1`;
  const dbLatencyMs = Date.now() - started;
  return {
    users,
    activity,
    providers: providers.map((p) => ({
      ...p,
      health: p.requests === 0 ? "unknown" : p.failures / p.requests > 0.5 ? "degraded" : p.failures / p.requests > 0.1 ? "warning" : "healthy",
    })),
    errorCodes,
    security,
    recentSecurity,
    system: {
      dbLatencyMs,
      node: process.version,
      region: process.env.VERCEL_REGION ?? "local",
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
      time: new Date().toISOString(),
    },
  };
}

export async function adminListUsers(q: string | undefined, limit = 100) {
  const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return sql`
    select u.id, u.email, u.display_name, u.is_guest, u.role, u.status, u.created_at, u.last_seen_at,
      (select count(*)::int from app.conversations c where c.user_id = u.id) as conversations,
      (select count(*)::int from app.usage_records r where r.user_id = u.id and r.kind = 'chat') as requests,
      (select array_agg(provider) from app.provider_credentials p where p.user_id = u.id) as providers
    from app.users u
    where ${pattern}::text is null or u.email ilike ${pattern} or u.display_name ilike ${pattern}
    order by u.created_at desc limit ${limit}
  `;
}

export async function adminUpdateUser(actorId: string, userId: string, patch: { status?: "active" | "suspended"; role?: "user" | "admin" }) {
  if (actorId === userId) throw errors.badRequest("You cannot change your own role or status.");
  const [row] = await sql`
    update app.users set status = coalesce(${patch.status ?? null}, status), role = coalesce(${patch.role ?? null}, role), updated_at = now()
    where id = ${userId} and not is_guest returning id, email, role, status
  `;
  if (!row) throw errors.notFound("User not found.");
  if (patch.status === "suspended") await sql`delete from app.sessions where user_id = ${userId}`;
  await sql`insert into app.security_events (user_id, event, detail) values (${actorId}, 'admin_update_user', ${JSON.stringify({ target: userId, ...patch })}::text::jsonb)`;
  return row;
}

export async function cleanupExpired() {
  await sql`delete from app.sessions where expires_at < now()`;
  await sql`delete from app.rate_limits where window_start < now() - interval '1 day'`;
  // Guests inactive for 30 days are removed along with their data (documented guest limitation).
  await sql`delete from app.users where is_guest and last_seen_at < now() - interval '30 days'`;
}
