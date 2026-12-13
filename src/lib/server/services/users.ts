import "server-only";
import { sql } from "../db";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../crypto";
import { env } from "../env";
import { errors, ApiError } from "../http";
import { toAuthUser, type AuthUser } from "../auth";
import { recordSecurityEvent } from "../ratelimit";

const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;


/**
 * Registers an account. When the request comes from a guest session, the
 * guest user is upgraded in place so their conversations and settings carry over.
 */
export async function registerUser(
  input: { email: string; password: string; displayName: string },
  guest: AuthUser | null,
  ipHash: string,
): Promise<AuthUser> {
  const email = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);
  const role = env.adminEmails.includes(email) ? "admin" : "user";
  const [existing] = await sql`select id from app.users where email = ${email}`;
  if (existing) {
    await recordSecurityEvent("register_duplicate", null, ipHash);
    throw errors.conflict("An account with this email already exists. Try signing in instead.");
  }
  let row;
  if (guest?.isGuest) {
    [row] = await sql`
      update app.users set email = ${email}, password_hash = ${passwordHash}, display_name = ${input.displayName},
        is_guest = false, role = ${role}, updated_at = now()
      where id = ${guest.id} and is_guest returning id, email, display_name, is_guest, role, status, created_at
    `;
  }
  if (!row) {
    [row] = await sql`
      insert into app.users (email, password_hash, display_name, role)
      values (${email}, ${passwordHash}, ${input.displayName}, ${role}) returning id, email, display_name, is_guest, role, status, created_at
    `;
    await sql`insert into app.user_preferences (user_id) values (${row.id}) on conflict do nothing`;
  }
  await recordSecurityEvent("register", row.id, ipHash);
  return toAuthUser(row as never);
}

export async function authenticate(emailRaw: string, password: string, ipHash: string): Promise<AuthUser> {
  const email = emailRaw.trim().toLowerCase();
  const [row] = await sql`select id, email, display_name, is_guest, role, status, created_at, password_hash, failed_logins, locked_until from app.users where email = ${email} and not is_guest`;
  const generic = new ApiError(401, "invalid_credentials", "Incorrect email or password.");
  if (!row) {
    await burnPasswordCheck(password);
    await recordSecurityEvent("login_failed", null, ipHash, { reason: "unknown_email" });
    throw generic;
  }
  if (row.locked_until && new Date(row.locked_until) > new Date()) {
    await recordSecurityEvent("login_locked", row.id, ipHash);
    throw new ApiError(423, "account_locked", `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
  }
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) {
    const failures = row.failed_logins + 1;
    await sql`
      update app.users set failed_logins = ${failures >= LOCK_AFTER ? 0 : failures},
        locked_until = ${failures >= LOCK_AFTER ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null}
      where id = ${row.id}
    `;
    await recordSecurityEvent("login_failed", row.id, ipHash, { reason: "bad_password" });
    throw generic;
  }
  if (row.status !== "active") throw errors.forbidden("This account has been suspended. Contact the administrator.");
  await sql`update app.users set failed_logins = 0, locked_until = null, last_seen_at = now() where id = ${row.id}`;
  await recordSecurityEvent("login", row.id, ipHash);
  return toAuthUser(row as never);
}

export async function updateProfile(userId: string, displayName: string): Promise<AuthUser> {
  const [row] = await sql`update app.users set display_name = ${displayName}, updated_at = now() where id = ${userId} returning id, email, display_name, is_guest, role, status, created_at`;
  return toAuthUser(row as never);
}

export async function changePassword(userId: string, current: string, next: string, keepSessionId: string): Promise<void> {
  const [row] = await sql`select password_hash from app.users where id = ${userId} and not is_guest`;
  if (!row || !(await verifyPassword(current, row.password_hash))) throw errors.badRequest("Current password is incorrect.");
  await sql`update app.users set password_hash = ${await hashPassword(next)}, updated_at = now() where id = ${userId}`;
  await sql`delete from app.sessions where user_id = ${userId} and id <> ${keepSessionId}`;
  await recordSecurityEvent("password_changed", userId, null);
}

/** Everything we store about the user, excluding secrets (API keys and password hashes). */
export async function exportUserData(userId: string) {
  const [user] = await sql`select id, email, display_name, is_guest, role, created_at, updated_at from app.users where id = ${userId}`;
  const [preferences] = await sql`select theme, default_provider, default_model, memory_enabled, send_on_enter from app.user_preferences where user_id = ${userId}`;
  const providers = await sql`select provider, key_hint, status, created_at, updated_at from app.provider_credentials where user_id = ${userId}`;
  const conversations = await sql`select id, title, archived, system_prompt, temperature, created_at, updated_at from app.conversations where user_id = ${userId} order by created_at`;
  const messages = await sql`
    select id, conversation_id, role, content, provider, model, status, error, input_tokens, output_tokens, created_at
    from app.messages where user_id = ${userId} order by conversation_id, seq
  `;
  const memories = await sql`select content, enabled, created_at from app.user_memories where user_id = ${userId}`;
  const usage = await sql`
    select provider, model, kind, success, error_code, input_tokens, output_tokens, estimated_cost_usd, created_at
    from app.usage_records where user_id = ${userId} order by created_at
  `;
  return {
    exportedAt: new Date().toISOString(),
    note: "API keys are never exported. Costs are estimates, not provider billing.",
    user,
    preferences: preferences ?? null,
    providers,
    conversations: conversations.map((c) => ({ ...c, messages: messages.filter((m) => m.conversation_id === c.id) })),
    memories,
    usage,
  };
}

export async function deleteAccount(userId: string): Promise<void> {
  // Foreign keys cascade to sessions, credentials, conversations, messages, memories and usage.
  await sql`delete from app.users where id = ${userId}`;
}
