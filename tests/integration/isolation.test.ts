import { describe, expect, it } from "vitest";
import { Client, readEvents, setupCleanDatabase, ownerSql } from "./helpers";
import * as register from "@/app/api/auth/register/route";
import * as guest from "@/app/api/auth/guest/route";
import * as provider from "@/app/api/providers/[provider]/route";
import * as chat from "@/app/api/chat/route";
import * as conversation from "@/app/api/conversations/[id]/route";
import * as conversations from "@/app/api/conversations/route";
import * as exportRoute from "@/app/api/conversations/[id]/export/route";
import * as memories from "@/app/api/memories/route";
import * as memory from "@/app/api/memories/[id]/route";
import * as accountExport from "@/app/api/account/export/route";
import * as account from "@/app/api/account/route";
import * as adminOverview from "@/app/api/admin/overview/route";
import * as adminUsers from "@/app/api/admin/users/route";
import * as adminUser from "@/app/api/admin/users/[id]/route";
import * as cron from "@/app/api/cron/cleanup/route";

setupCleanDatabase();
const noCtx = { params: Promise.resolve({}) };
const idctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function user(email: string) {
  const c = new Client();
  const res = c.absorb(await register.POST(c.request("/api/auth/register", { method: "POST", json: { email, password: "supersecret1", displayName: email.split("@")[0] } }), noCtx));
  const id = (await res.json()).user.id as string;
  await provider.PUT(c.request("/api/providers/mock", { method: "PUT", json: { apiKey: "mock-key-for-" + id.slice(0, 6) } }), { params: Promise.resolve({ provider: "mock" }) });
  return { c, id };
}

async function chatAs(c: Client, body: Record<string, unknown>) {
  const res = await chat.POST(c.request("/api/chat", { method: "POST", json: { provider: "mock", model: "mock-fast", ...body } }), noCtx);
  return { res, events: res.ok ? await readEvents(res) : [] };
}

describe("user-level data isolation", () => {
  it("another user cannot read, modify, export, continue or delete a conversation", async () => {
    const alice = await user("alice@example.com");
    const bob = await user("bob@example.com");
    const { events } = await chatAs(alice.c, { content: "Alice's private note" });
    const id = events[0].conversationId as string;

    expect((await conversation.GET(bob.c.request(`/api/conversations/${id}`), idctx(id))).status).toBe(404);
    expect((await conversation.PATCH(bob.c.request(`/api/conversations/${id}`, { method: "PATCH", json: { title: "pwned" } }), idctx(id))).status).toBe(404);
    expect((await exportRoute.GET(bob.c.request(`/api/conversations/${id}/export`), idctx(id))).status).toBe(404);
    expect((await chatAs(bob.c, { conversationId: id, content: "inject" })).res.status).toBe(404);
    expect((await conversation.DELETE(bob.c.request(`/api/conversations/${id}`, { method: "DELETE" }), idctx(id))).status).toBe(404);

    const bobList = await (await conversations.GET(bob.c.request("/api/conversations?q=private"), noCtx)).json();
    expect(bobList.conversations).toHaveLength(0);
    const bobExport = await (await accountExport.GET(bob.c.request("/api/account/export"), noCtx)).text();
    expect(bobExport).not.toContain("Alice's private note");

    const [row] = await ownerSql`select title from app.conversations where id = ${id}`;
    expect(row.title).not.toBe("pwned");
    const [{ count }] = await ownerSql`select count(*)::int as count from app.messages where conversation_id = ${id}`;
    expect(count).toBe(2);
  });

  it("edit/regenerate cannot target another user's messages", async () => {
    const alice = await user("alice@example.com");
    const bob = await user("bob@example.com");
    const a = await chatAs(alice.c, { content: "mine" });
    const bobConv = await chatAs(bob.c, { content: "bob's" });
    const res = await chatAs(bob.c, { conversationId: bobConv.events[0].conversationId, mode: "edit", messageId: a.events[0].userMessage.id, content: "hijack" });
    expect(res.res.status).toBe(404);
  });

  it("memories are private to their owner", async () => {
    const alice = await user("alice@example.com");
    const bob = await user("bob@example.com");
    const m = await (await memories.POST(alice.c.request("/api/memories", { method: "POST", json: { content: "Alice likes tea" } }), noCtx)).json();
    expect((await (await memories.GET(bob.c.request("/api/memories"), noCtx)).json()).memories).toHaveLength(0);
    expect((await memory.PATCH(bob.c.request(`/api/memories/${m.memory.id}`, { method: "PATCH", json: { enabled: false } }), idctx(m.memory.id))).status).toBe(404);
    expect((await memory.DELETE(bob.c.request(`/api/memories/${m.memory.id}`, { method: "DELETE" }), idctx(m.memory.id))).status).toBe(404);
  });

  it("each user's credential is bound to them (ciphertext swap fails to decrypt)", async () => {
    const alice = await user("alice@example.com");
    const bob = await user("bob@example.com");
    // Simulate a database-level attack: copy Alice's encrypted key onto Bob's row.
    await ownerSql`
      update app.provider_credentials b set ciphertext = a.ciphertext, iv = a.iv, auth_tag = a.auth_tag
      from app.provider_credentials a where a.user_id = ${alice.id} and b.user_id = ${bob.id}
    `;
    const { getApiKey } = await import("@/lib/server/services/credentials");
    await expect(getApiKey(bob.id, "mock")).rejects.toThrow();
    expect(await getApiKey(alice.id, "mock")).toMatch(/^mock-key-for-/);
  });

  it("requires a session for every data endpoint", async () => {
    const anon = new Client();
    expect((await conversations.GET(anon.request("/api/conversations"), noCtx)).status).toBe(401);
    expect((await memories.GET(anon.request("/api/memories"), noCtx)).status).toBe(401);
    expect((await chatAs(anon, { content: "x" })).res.status).toBe(401);
    expect((await accountExport.GET(anon.request("/api/account/export"), noCtx)).status).toBe(401);
  });
});

describe("admin area", () => {
  it("is forbidden to regular users and guests", async () => {
    const bob = await user("bob@example.com");
    expect((await adminOverview.GET(bob.c.request("/api/admin/overview"), noCtx)).status).toBe(403);
    const g = new Client();
    g.absorb(await guest.POST(g.request("/api/auth/guest", { method: "POST" }), noCtx));
    expect((await adminUsers.GET(g.request("/api/admin/users"), noCtx)).status).toBe(403);
  });

  it("shows aggregates without keys or message content, and can suspend users", async () => {
    const admin = await user("admin@test.local");
    const bob = await user("bob@example.com");
    await chatAs(bob.c, { content: "very secret message content" });
    await chatAs(bob.c, { content: "fail", model: "mock-error" });
    const overviewText = await (await adminOverview.GET(admin.c.request("/api/admin/overview"), noCtx)).text();
    const usersText = await (await adminUsers.GET(admin.c.request("/api/admin/users"), noCtx)).text();
    for (const text of [overviewText, usersText]) {
      expect(text).not.toContain("very secret message content");
      expect(text).not.toContain("mock-key-for");
      expect(text).not.toMatch(/ciphertext|password_hash|token_hash/);
    }
    const overview = JSON.parse(overviewText);
    expect(overview.users.registered).toBe(2);
    expect(overview.providers.find((p: { provider: string }) => p.provider === "mock").failures).toBe(1);

    const res = await adminUser.PATCH(admin.c.request(`/api/admin/users/${bob.id}`, { method: "PATCH", json: { status: "suspended" } }), idctx(bob.id));
    expect(res.status).toBe(200);
    expect((await conversations.GET(bob.c.request("/api/conversations"), noCtx)).status).toBe(401);
    expect((await adminUser.PATCH(admin.c.request(`/api/admin/users/${admin.id}`, { method: "PATCH", json: { role: "user" } }), idctx(admin.id))).status).toBe(400);
  });
});

describe("account data rights", () => {
  it("exports personal data without secrets", async () => {
    const alice = await user("alice@example.com");
    await chatAs(alice.c, { content: "export me" });
    const res = await accountExport.GET(alice.c.request("/api/account/export"), noCtx);
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const text = await res.text();
    expect(text).toContain("export me");
    expect(text).not.toMatch(/mock-key-for|ciphertext|password_hash|auth_tag/);
  });

  it("deleting the account removes all associated data", async () => {
    const alice = await user("alice@example.com");
    await chatAs(alice.c, { content: "bye" });
    await memories.POST(alice.c.request("/api/memories", { method: "POST", json: { content: "x" } }), noCtx);
    expect((await account.DELETE(alice.c.request("/api/account", { method: "DELETE", json: { confirm: "nope" } }), noCtx)).status).toBe(400);
    const res = await account.DELETE(alice.c.request("/api/account", { method: "DELETE", json: { confirm: "DELETE" } }), noCtx);
    expect(res.status).toBe(200);
    for (const table of ["users", "sessions", "provider_credentials", "conversations", "messages", "user_memories", "usage_records"]) {
      const [{ count }] = await ownerSql`select count(*)::int as count from ${ownerSql("app." + table)}`;
      expect({ table, count }).toEqual({ table, count: 0 });
    }
  });
});

describe("maintenance cron", () => {
  it("requires the cron secret and removes stale guests", async () => {
    const g = new Client();
    g.absorb(await guest.POST(g.request("/api/auth/guest", { method: "POST" }), noCtx));
    await ownerSql`update app.users set last_seen_at = now() - interval '40 days' where is_guest`;
    expect((await cron.GET(g.request("/api/cron/cleanup"), noCtx)).status).toBe(401);
    const ok = await cron.GET(g.request("/api/cron/cleanup", { headers: { authorization: "Bearer test-cron-secret" } }), noCtx);
    expect(ok.status).toBe(200);
    const [{ count }] = await ownerSql`select count(*)::int as count from app.users`;
    expect(count).toBe(0);
  });
});
