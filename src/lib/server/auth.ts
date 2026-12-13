import "server-only";
import { sql } from "./db";
import { randomToken, sha256 } from "./crypto";
import { env } from "./env";
import { errors } from "./http";

export const SESSION_TTL_DAYS = 30;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export function sessionCookieName(): string {
  return env.isProduction ? "__Host-jc_session" : "jc_session";
}

export interface AuthUser {
  id: string;
  email: string | null;
  displayName: string;
  isGuest: boolean;
  role: "user" | "admin";
  status: "active" | "suspended";
  createdAt: string;
}

interface UserRow {
  id: string;
  email: string | null;
  display_name: string;
  is_guest: boolean;
  role: "user" | "admin";
  status: "active" | "suspended";
  created_at: Date;
}

export function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isGuest: row.is_guest,
    role: row.role,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (name && !(name in out)) {
      try {
        out[name] = decodeURIComponent(value);
      } catch {
        out[name] = value;
      }
    }
  }
  return out;
}

export function readSessionToken(req: Request): string | null {
  const token = parseCookies(req.headers.get("cookie"))[sessionCookieName()];
  return token && /^[A-Za-z0-9_-]{20,128}$/.test(token) ? token : null;
}

export async function getSessionUser(req: Request): Promise<{ user: AuthUser; sessionId: string } | null> {
  const token = readSessionToken(req);
  if (!token) return null;
  const rows = await sql<(UserRow & { session_id: string; last_used_at: Date })[]>`
    select u.id, u.email, u.display_name, u.is_guest, u.role, u.status, u.created_at,
           s.id as session_id, s.last_used_at
    from app.sessions s
    join app.users u on u.id = s.user_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now()
  `;
  const row = rows[0];
  if (!row) return null;
  if (row.status !== "active") return null;
  if (Date.now() - new Date(row.last_used_at).getTime() > TOUCH_INTERVAL_MS) {
    await sql`update app.sessions set last_used_at = now() where id = ${row.session_id}`;
    await sql`update app.users set last_seen_at = now() where id = ${row.id}`;
  }
  return { user: toAuthUser(row), sessionId: row.session_id };
}

export async function requireUser(req: Request, opts: { allowGuest?: boolean } = {}): Promise<AuthUser> {
  const session = await getSessionUser(req);
  if (!session) throw errors.unauthorized();
  if (opts.allowGuest === false && session.user.isGuest) {
    throw errors.forbidden("Create a free account to use this feature.");
  }
  return session.user;
}

export async function requireAdmin(req: Request): Promise<AuthUser> {
  const user = await requireUser(req, { allowGuest: false });
  if (user.role !== "admin") throw errors.forbidden();
  return user;
}

export async function createSession(userId: string, req: Request): Promise<string> {
  const token = randomToken(32);
  const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 300);
  await sql`
    insert into app.sessions (user_id, token_hash, expires_at, user_agent)
    values (${userId}, ${sha256(token)}, now() + make_interval(days => ${SESSION_TTL_DAYS}), ${userAgent})
  `;
  return token;
}

export function sessionCookie(token: string): string {
  const parts = [
    `${sessionCookieName()}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_DAYS * 24 * 60 * 60}`,
  ];
  if (env.isProduction) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(): string {
  const parts = [`${sessionCookieName()}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (env.isProduction) parts.push("Secure");
  return parts.join("; ");
}

export async function destroySession(req: Request): Promise<void> {
  const token = readSessionToken(req);
  if (token) await sql`delete from app.sessions where token_hash = ${sha256(token)}`;
}

export async function createGuestUser(): Promise<UserRow> {
  const [row] = await sql<UserRow[]>`
    insert into app.users (is_guest, display_name) values (true, 'Guest')
    returning id, email, display_name, is_guest, role, status, created_at
  `;
  await sql`insert into app.user_preferences (user_id) values (${row.id})`;
  return row;
}
