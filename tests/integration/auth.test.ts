import { describe, expect, it } from "vitest";
import { Client, setupCleanDatabase, ownerSql } from "./helpers";
import * as register from "@/app/api/auth/register/route";
import * as login from "@/app/api/auth/login/route";
import * as logout from "@/app/api/auth/logout/route";
import * as guest from "@/app/api/auth/guest/route";
import * as me from "@/app/api/auth/me/route";
import * as conversations from "@/app/api/conversations/route";
import * as password from "@/app/api/account/password/route";

setupCleanDatabase();
const ctx = { params: Promise.resolve({}) };

async function signUp(c: Client, email = "ana@example.com", pw = "supersecret1") {
  return c.absorb(await register.POST(c.request("/api/auth/register", { method: "POST", json: { email, password: pw, displayName: "Ana" } }), ctx));
}

describe("registration and login", () => {
  it("registers, returns no secrets, and sets an HttpOnly session cookie", async () => {
    const c = new Client();
    const res = await signUp(c);
    expect(res.status).toBe(201);
    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    const body = await res.json();
    expect(body.user.email).toBe("ana@example.com");
    expect(JSON.stringify(body)).not.toMatch(/password|hash/i);
    const meBody = await (await me.GET(c.request("/api/auth/me"), ctx)).json();
    expect(meBody.user.id).toBe(body.user.id);
    // session tokens are stored hashed
    const [s] = await ownerSql`select token_hash from app.sessions where user_id = ${body.user.id}`;
    expect(c.cookie).not.toContain(s.token_hash);
  });

  it("validates input and rejects duplicate emails", async () => {
    const c = new Client();
    const bad = await register.POST(c.request("/api/auth/register", { method: "POST", json: { email: "nope", password: "short", displayName: "" } }), ctx);
    expect(bad.status).toBe(400);
    const details = (await bad.json()).error.details;
    expect(Object.keys(details)).toEqual(expect.arrayContaining(["email", "password", "displayName"]));
    await signUp(c);
    const dup = await signUp(new Client(), "ANA@example.com");
    expect(dup.status).toBe(409);
  });

  it("gives a generic error for bad credentials and locks after repeated failures", async () => {
    await signUp(new Client());
    const c = new Client();
    const unknown = await login.POST(c.request("/api/auth/login", { method: "POST", json: { email: "ghost@example.com", password: "whatever1" } }), ctx);
    const wrong = await login.POST(c.request("/api/auth/login", { method: "POST", json: { email: "ana@example.com", password: "wrongpass1" } }), ctx);
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect((await unknown.json()).error.message).toBe((await wrong.json()).error.message);
    for (let i = 0; i < 4; i++) await login.POST(c.request("/api/auth/login", { method: "POST", json: { email: "ana@example.com", password: "wrongpass1" } }), ctx);
    const locked = await login.POST(c.request("/api/auth/login", { method: "POST", json: { email: "ana@example.com", password: "supersecret1" } }), ctx);
    expect(locked.status).toBe(423);
  });

  it("logs in and logs out (server-side session revocation)", async () => {
    await signUp(new Client());
    const c = new Client();
    const res = c.absorb(await login.POST(c.request("/api/auth/login", { method: "POST", json: { email: "ana@example.com", password: "supersecret1" } }), ctx));
    expect(res.status).toBe(200);
    const stolen = c.cookie;
    c.absorb(await logout.POST(c.request("/api/auth/logout", { method: "POST" }), ctx));
    const replay = new Client();
    replay.cookie = stolen;
    expect((await conversations.GET(replay.request("/api/conversations"), ctx)).status).toBe(401);
  });

  it("upgrades a guest in place so their conversations carry over", async () => {
    const c = new Client();
    c.absorb(await guest.POST(c.request("/api/auth/guest", { method: "POST" }), ctx));
    const created = await (await conversations.POST(c.request("/api/conversations", { method: "POST" }), ctx)).json();
    const res = await signUp(c, "guest@example.com");
    expect(res.status).toBe(201);
    const list = await (await conversations.GET(c.request("/api/conversations"), ctx)).json();
    expect(list.conversations.map((x: { id: string }) => x.id)).toContain(created.conversation.id);
    const [{ count }] = await ownerSql`select count(*)::int as count from app.users where is_guest`;
    expect(count).toBe(0);
  });

  it("grants admin to configured emails only", async () => {
    const admin = await (await signUp(new Client(), "admin@test.local")).json();
    const normal = await (await signUp(new Client(), "user@test.local")).json();
    expect(admin.user.role).toBe("admin");
    expect(normal.user.role).toBe("user");
  });

  it("changing the password revokes other sessions", async () => {
    const a = new Client();
    await signUp(a);
    const b = new Client();
    b.absorb(await login.POST(b.request("/api/auth/login", { method: "POST", json: { email: "ana@example.com", password: "supersecret1" } }), ctx));
    const res = await password.POST(a.request("/api/account/password", { method: "POST", json: { currentPassword: "supersecret1", newPassword: "newsecret22" } }), ctx);
    expect(res.status).toBe(200);
    expect((await conversations.GET(a.request("/api/conversations"), ctx)).status).toBe(200);
    expect((await conversations.GET(b.request("/api/conversations"), ctx)).status).toBe(401);
  });
});

describe("request protection", () => {
  it("blocks state-changing requests without a matching Origin", async () => {
    const c = new Client();
    const res = await guest.POST(c.request("/api/auth/guest", { method: "POST", headers: { origin: "https://evil.example" } }), ctx);
    expect(res.status).toBe(403);
  });

  it("rate limits repeated login attempts per IP", async () => {
    const c = new Client("10.9.9.9");
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (await login.POST(c.request("/api/auth/login", { method: "POST", json: { email: `x${i}@e.com`, password: "whatever12" } }), ctx)).status;
    }
    expect(last).toBe(429);
  });

  it("rejects non-JSON bodies", async () => {
    const c = new Client();
    const req = new Request("http://localhost:3000/api/auth/login", { method: "POST", headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "text/plain" }, body: "x" });
    expect((await login.POST(req, ctx)).status).toBe(400);
    void c;
  });
});
