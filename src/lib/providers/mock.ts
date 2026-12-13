import { ProviderError, type ChatRequest, type ModelInfo, type ProviderAdapter, type StreamEvent } from "./types";

/**
 * Deterministic offline provider used by automated tests and local demos.
 * Only registered when ENABLE_MOCK_PROVIDER=1; never available in production builds by default.
 */
function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    });
  });
}

export const mock: ProviderAdapter = {
  id: "mock",
  name: "Mock (testing)",

  async listModels(apiKey): Promise<ModelInfo[]> {
    if (!apiKey.startsWith("mock-")) throw new ProviderError("mock", "invalid_key", 401);
    return [
      { id: "mock-fast", label: "Mock Fast" },
      { id: "mock-slow", label: "Mock Slow" },
      { id: "mock-error", label: "Mock Error" },
    ];
  },

  async *streamChat(req: ChatRequest): AsyncGenerator<StreamEvent> {
    if (!req.apiKey.startsWith("mock-")) throw new ProviderError("mock", "invalid_key", 401);
    if (req.model === "mock-error") throw new ProviderError("mock", "provider_unavailable", 503, "simulated outage");
    const last = req.messages[req.messages.length - 1]?.content ?? "";
    const isTitle = req.system?.includes("short title");
    const reply = isTitle
      ? `Title: ${last.replace(/^User:\s*/, "").split("\n")[0].split(/\s+/).slice(0, 5).join(" ").replace(/[?.!]+$/, "")}`
      : `**${req.model}** received ${req.messages.length} message(s). You said: "${last}"\n\n\`\`\`ts\nconst context = ${req.messages.length};\n\`\`\``;
    const words = reply.split(/(?<=\s)/);
    const delay = req.model === "mock-slow" ? 120 : 5;
    for (const w of words) {
      await sleep(delay, req.signal);
      yield { type: "delta", text: w };
    }
    yield {
      type: "usage",
      inputTokens: req.messages.reduce((n, m) => n + Math.ceil(m.content.length / 4), 0),
      outputTokens: Math.ceil(reply.length / 4),
    };
  },
};
