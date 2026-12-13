import { describe, expect, it } from "vitest";
import { buildHistory, buildSystemPrompt, cleanTitle, fallbackTitle } from "@/lib/server/services/chat";
import { estimateCostUsd, priceFor } from "@/lib/providers/catalog";
import { redact } from "@/lib/server/logger";

describe("buildHistory", () => {
  it("drops failed/empty turns and merges consecutive roles", () => {
    const h = buildHistory([
      { role: "user", content: "first", status: "complete" },
      { role: "assistant", content: "", status: "error" },
      { role: "user", content: "second", status: "complete" },
      { role: "assistant", content: "partial", status: "stopped" },
      { role: "user", content: "third", status: "complete" },
    ]);
    expect(h).toEqual([
      { role: "user", content: "first\n\nsecond" },
      { role: "assistant", content: "partial" },
      { role: "user", content: "third" },
    ]);
  });

  it("trims the oldest turns to the budget and always starts with a user turn", () => {
    const rows = [
      { role: "user" as const, content: "a".repeat(50), status: "complete" },
      { role: "assistant" as const, content: "b".repeat(50), status: "complete" },
      { role: "user" as const, content: "c".repeat(10), status: "complete" },
    ];
    expect(buildHistory(rows, 70)).toEqual([{ role: "user", content: "c".repeat(10) }]);
  });
});

describe("prompts and titles", () => {
  it("includes memories and conversation instructions", () => {
    const p = buildSystemPrompt("Be brief.", ["Prefers TypeScript"]);
    expect(p).toContain("- Prefers TypeScript");
    expect(p).toContain("Be brief.");
    expect(buildSystemPrompt("", [])).not.toContain("remember");
  });

  it("cleans generated titles and falls back to the first message", () => {
    expect(cleanTitle('Title: "Planning a Trip to Lisbon"')).toBe("Planning a Trip to Lisbon");
    expect(cleanTitle("  ")).toBeNull();
    expect(fallbackTitle("short question")).toBe("short question");
    expect(fallbackTitle("x".repeat(100)).length).toBeLessThanOrEqual(48);
  });
});

describe("cost estimates", () => {
  it("uses the longest matching price prefix", () => {
    expect(priceFor("claude-opus-5-5-20261101")).toEqual({ input: 4, output: 20 });
    expect(priceFor("claude-opus-5-20260601")).toEqual({ input: 5, output: 25 });
    expect(priceFor("unknown-model")).toBeNull();
  });

  it("computes USD from tokens and returns null when unknown", () => {
    expect(estimateCostUsd("gpt-6.2-sol", 1_000_000, 100_000)).toBeCloseTo(3);
    expect(estimateCostUsd("unknown", 10, 10)).toBeNull();
    expect(estimateCostUsd("gpt-6.2-sol", null, 10)).toBeNull();
  });
});

describe("logger redaction", () => {
  it("removes sensitive fields and key-shaped strings", () => {
    expect(redact({ apiKey: "x", nested: { password: "p" }, msg: "used sk-abcdefghijk1234" })).toEqual({
      apiKey: "[redacted]",
      nested: { password: "[redacted]" },
      msg: "used [redacted]",
    });
  });
});
