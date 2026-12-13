import { afterAll, beforeEach } from "vitest";
import postgres from "postgres";
import { getSql } from "@/lib/server/db";

const owner = postgres(process.env.TEST_OWNER_DATABASE_URL ?? "postgres://joe:joe@localhost:5432/joechatbot_test", { max: 1, onnotice: () => {} });

export const ORIGIN = "http://localhost:3000";

/** A tiny cookie-jar client that calls Next route handlers directly. */
export class Client {
  cookie = "";
  constructor(public ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`) {}

  request(path: string, init: { method?: string; json?: unknown; headers?: Record<string, string>; signal?: AbortSignal } = {}) {
    const headers: Record<string, string> = {
      host: "localhost:3000",
      origin: ORIGIN,
      "x-forwarded-for": this.ip,
      ...(this.cookie ? { cookie: this.cookie } : {}),
      ...(init.json !== undefined ? { "content-type": "application/json" } : {}),
      ...init.headers,
    };
    return new Request(`${ORIGIN}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal: init.signal,
    });
  }

  absorb(res: Response) {
    const set = res.headers.get("set-cookie");
    if (set) {
      const pair = set.split(";")[0];
      this.cookie = pair.endsWith("=") ? "" : pair;
    }
    return res;
  }
}

export async function readEvents(res: Response) {
  const text = await res.text();
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

export function setupCleanDatabase() {
  beforeEach(async () => {
    await owner`truncate app.users, app.rate_limits, app.security_events cascade`;
  });
  afterAll(async () => {
    await owner.end();
    await getSql().end();
    (globalThis as { __joeSql?: unknown }).__joeSql = undefined;
  });
}

/** Owner connection for assertions that need to look at raw rows. */
export const ownerSql = owner;
