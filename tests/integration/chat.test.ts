import { describe, expect, it } from "vitest";
import { Client, readEvents, setupCleanDatabase, ownerSql } from "./helpers";
import * as guest from "@/app/api/auth/guest/route";
import * as providers from "@/app/api/providers/route";
import * as provider from "@/app/api/providers/[provider]/route";
import * as chat from "@/app/api/chat/route";
import * as conversation from "@/app/api/conversations/[id]/route";
import * as conversations from "@/app/api/conversations/route";
import * as exportRoute from "@/app/api/conversations/[id]/export/route";
import * as usage from "@/app/api/usage/route";
import * as memories from "@/app/api/memories/route";

setupCleanDatabase();
const noCtx = { params: Promise.resolve({}) };
const pctx = (p: string) => ({ params: Promise.resolve({ provider: p }) });
const idctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function guestWithMock() {
  const c = new Client();
  c.absorb(await guest.POST(c.request("/api/auth/guest", { method: "POST" }), noCtx));
  const res = await provider.PUT(c.request("/api/providers/mock", { method: "PUT", json: { apiKey: "mock-secret-key-123" } }), pctx("mock"));
  expect(res.status).toBe(200);
  return c;
}

async function send(c: Client, body: Record<string, unknown>) {
  const res = await chat.POST(c.request("/api/chat", { method: "POST", json: { provider: "mock", model: "mock-fast", ...body } }), noCtx);
  return { res, events: res.ok ? await readEvents(res) : [] };
}

describe("provider credentials", () => {
  it("validates, encrypts and never returns the raw key", async () => {
    const c = await guestWithMock();
    const list = await (await providers.GET(c.request("/api/providers"), noCtx)).text();
    expect(list).not.toContain("mock-secret-key-123");
    expect(list).toContain("••••-123");
    const [row] = await ownerSql`select ciphertext, iv, auth_tag, key_hint from app.provider_credentials`;
    expect(row.ciphertext).not.toContain("mock-secret");
    expect(JSON.stringify(row)).not.toContain("mock-secret-key-123");
  });

  it("refuses keys the provider rejects and stores nothing", async () => {
    const c = new Client();
    c.absorb(await guest.POST(c.request("/api/auth/guest", { method: "POST" }), noCtx));
    const res = await provider.PUT(c.request("/api/providers/mock", { method: "PUT", json: { apiKey: "wrong-key-123456" } }), pctx("mock"));
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/rejected/i);
    const [{ count }] = await ownerSql`select count(*)::int as count from app.provider_credentials`;
    expect(count).toBe(0);
  });

  it("replaces and deletes keys", async () => {
    const c = await guestWithMock();
    await provider.PUT(c.request("/api/providers/mock", { method: "PUT", json: { apiKey: "mock-replacement-999" } }), pctx("mock"));
    const [row] = await ownerSql`select key_hint from app.provider_credentials`;
    expect(row.key_hint).toBe("••••-999");
    expect((await provider.DELETE(c.request("/api/providers/mock", { method: "DELETE" }), pctx("mock"))).status).toBe(200);
    const { res } = await send(c, { content: "hi" });
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/Connect your mock API key/);
  });

  it("rejects unknown providers", async () => {
    const c = await guestWithMock();
    expect((await provider.PUT(c.request("/api/providers/evil", { method: "PUT", json: { apiKey: "whatever-123" } }), pctx("evil"))).status).toBe(404);
  });
});

describe("chat streaming and persistence", () => {
  it("streams a reply, persists both turns and generates a title", async () => {
    const c = await guestWithMock();
    const { res, events } = await send(c, { content: "Plan a trip to Lisbon" });
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const types = events.map((e) => e.type);
    expect(types[0]).toBe("start");
    expect(types).toContain("delta");
    expect(types).toContain("done");
    expect(types).toContain("title");
    const done = events.find((e) => e.type === "done");
    expect(done.message.status).toBe("complete");
    expect(done.message.provider).toBe("mock");
    expect(done.message.model).toBe("mock-fast");
    expect(done.message.outputTokens).toBeGreaterThan(0);
    const convId = events[0].conversationId;
    const detail = await (await conversation.GET(c.request(`/api/conversations/${convId}`), idctx(convId))).json();
    expect(detail.conversation.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    expect(detail.conversation.title).not.toBe("New chat");
    const deltas = events.filter((e) => e.type === "delta").map((e) => e.text).join("");
    expect(detail.conversation.messages[1].content).toBe(deltas);
  });

  it("keeps context when switching models mid-conversation and labels each reply", async () => {
    const c = await guestWithMock();
    const first = await send(c, { content: "one" });
    const convId = first.events[0].conversationId;
    const second = await send(c, { conversationId: convId, content: "two", model: "mock-slow" });
    const reply = second.events.find((e) => e.type === "done").message;
    expect(reply.model).toBe("mock-slow");
    // mock echoes how many messages it received: user, assistant, user = 3
    expect(reply.content).toContain("received 3 message(s)");
    const detail = await (await conversation.GET(c.request(`/api/conversations/${convId}`), idctx(convId))).json();
    expect(detail.conversation.messages.filter((m: { role: string }) => m.role === "assistant").map((m: { model: string }) => m.model)).toEqual(["mock-fast", "mock-slow"]);
  });

  it("gives every new conversation an independent context", async () => {
    const c = await guestWithMock();
    await send(c, { content: "one" });
    const fresh = await send(c, { content: "unrelated" });
    expect(fresh.events.find((e) => e.type === "done").message.content).toContain("received 1 message(s)");
  });

  it("edit truncates later turns and resends", async () => {
    const c = await guestWithMock();
    const a = await send(c, { content: "first" });
    const convId = a.events[0].conversationId;
    const firstUserId = a.events[0].userMessage.id;
    await send(c, { conversationId: convId, content: "second" });
    const edited = await send(c, { conversationId: convId, mode: "edit", messageId: firstUserId, content: "first, edited" });
    expect(edited.events[0].truncatedIds.length).toBe(3);
    const detail = await (await conversation.GET(c.request(`/api/conversations/${convId}`), idctx(convId))).json();
    expect(detail.conversation.messages.map((m: { content: string }) => m.content.slice(0, 13))).toEqual(["first, edited", expect.stringContaining("**mock-fast**")]);
  });

  it("regenerate replaces the last reply", async () => {
    const c = await guestWithMock();
    const a = await send(c, { content: "hello" });
    const convId = a.events[0].conversationId;
    const oldId = a.events.find((e) => e.type === "done").message.id;
    const r = await send(c, { conversationId: convId, mode: "regenerate", model: "mock-slow" });
    expect(r.events[0].truncatedIds).toEqual([oldId]);
    const detail = await (await conversation.GET(c.request(`/api/conversations/${convId}`), idctx(convId))).json();
    expect(detail.conversation.messages).toHaveLength(2);
    expect(detail.conversation.messages[1].model).toBe("mock-slow");
  });

  it("stopping generation keeps the partial reply as 'stopped'", async () => {
    const c = await guestWithMock();
    const controller = new AbortController();
    const res = await chat.POST(c.request("/api/chat", { method: "POST", json: { provider: "mock", model: "mock-slow", content: "long answer please" }, signal: controller.signal }), noCtx);
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "";
    while (!buf.includes('"delta"')) buf += dec.decode((await reader.read()).value);
    const convId = JSON.parse(buf.split("\n")[0]).conversationId;
    controller.abort();
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 400));
    const detail = await (await conversation.GET(c.request(`/api/conversations/${convId}`), idctx(convId))).json();
    const reply = detail.conversation.messages[1];
    expect(reply.status).toBe("stopped");
    expect(reply.content.length).toBeGreaterThan(0);
    expect(reply.content).not.toContain("```");
  });

  it("provider failures are saved as error messages and counted in usage", async () => {
    const c = await guestWithMock();
    const { events } = await send(c, { content: "hi", model: "mock-error" });
    const err = events.find((e) => e.type === "error");
    expect(err.code).toBe("provider_unavailable");
    expect(err.retryable).toBe(true);
    expect(err.message.status).toBe("error");
    const u = await (await usage.GET(c.request("/api/usage"), noCtx)).json();
    expect(u.usage.totals.failures).toBe(1);
    expect(u.usage.recentErrors[0].errorCode).toBe("provider_unavailable");
  });

  it("includes saved memories in the system prompt only while enabled", async () => {
    const c = await guestWithMock();
    const m = await memories.POST(c.request("/api/memories", { method: "POST", json: { content: "My name is Ana" } }), noCtx);
    expect(m.status).toBe(201);
    const { activeMemoryText } = await import("@/lib/server/services/memories");
    const [{ id }] = await ownerSql`select id from app.users limit 1`;
    expect(await activeMemoryText(id)).toEqual(["My name is Ana"]);
    await ownerSql`update app.user_preferences set memory_enabled = false`;
    expect(await activeMemoryText(id)).toEqual([]);
  });

  it("validates chat input", async () => {
    const c = await guestWithMock();
    expect((await send(c, { content: "" })).res.status).toBe(400);
    expect((await send(c, { content: "x", model: "bad model id!" })).res.status).toBe(400);
    expect((await send(c, { content: "x", provider: "nope" })).res.status).toBe(400);
  });
});

describe("conversation management", () => {
  it("renames, archives, searches, exports and deletes", async () => {
    const c = await guestWithMock();
    const { events } = await send(c, { content: "Tell me about photosynthesis" });
    const id = events[0].conversationId;
    const renamed = await (await conversation.PATCH(c.request(`/api/conversations/${id}`, { method: "PATCH", json: { title: "Biology" } }), idctx(id))).json();
    expect(renamed.conversation.title).toBe("Biology");
    const search = await (await conversations.GET(c.request(`/api/conversations?q=photosynth`), noCtx)).json();
    expect(search.conversations[0].id).toBe(id);
    expect(search.conversations[0].snippet).toMatch(/photosynthesis/i);
    const literal = await (await conversations.GET(c.request(`/api/conversations?q=%25`), noCtx)).json();
    expect(literal.conversations).toHaveLength(0);
    await conversation.PATCH(c.request(`/api/conversations/${id}`, { method: "PATCH", json: { archived: true } }), idctx(id));
    expect((await (await conversations.GET(c.request(`/api/conversations`), noCtx)).json()).conversations).toHaveLength(0);
    expect((await (await conversations.GET(c.request(`/api/conversations?archived=true`), noCtx)).json()).conversations).toHaveLength(1);
    const md = await exportRoute.GET(c.request(`/api/conversations/${id}/export?format=md`), idctx(id));
    expect(md.headers.get("content-disposition")).toContain("Biology.md");
    const text = await md.text();
    expect(text).toContain("# Biology");
    expect(text).toContain("Tell me about photosynthesis");
    const json = await (await exportRoute.GET(c.request(`/api/conversations/${id}/export?format=json`), idctx(id))).json();
    expect(json.messages).toHaveLength(2);
    expect((await conversation.DELETE(c.request(`/api/conversations/${id}`, { method: "DELETE" }), idctx(id))).status).toBe(200);
    const [{ count }] = await ownerSql`select count(*)::int as count from app.messages`;
    expect(count).toBe(0);
  });

  it("rejects unknown patch fields", async () => {
    const c = await guestWithMock();
    const { events } = await send(c, { content: "x" });
    const id = events[0].conversationId;
    const res = await conversation.PATCH(c.request(`/api/conversations/${id}`, { method: "PATCH", json: { user_id: "someone-else" } }), idctx(id));
    expect(res.status).toBe(400);
  });
});
