"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyRound, Menu as MenuIcon, SlidersHorizontal, ArrowDown, Sparkles } from "lucide-react";
import { api, errorMessage, ApiClientError } from "@/lib/client/api";
import { readNdjson } from "@/lib/client/stream";
import type { ChatEvent, ConversationDetail, ConversationSummary, MessageDto, Preferences } from "@/lib/client/types";
import { useApp } from "../providers";
import { useToast } from "../ui/toast";
import { Button, Field, Input, Modal, Spinner } from "../ui/primitives";
import { Sidebar } from "./sidebar";
import { Composer } from "./composer";
import { ModelPicker, type ModelChoice } from "./model-picker";
import { AssistantMessage, UserMessage } from "./message";

const SUGGESTIONS = [
  "Explain the difference between TCP and UDP with a simple analogy",
  "Write a TypeScript function that debounces another function",
  "Draft a friendly follow-up email after a job interview",
  "Give me a 3-day itinerary for Lisbon on a budget",
];

let tempCounter = 0;
const tempId = () => `temp-${++tempCounter}`;

function blankMessage(role: "user" | "assistant", content: string, choice?: ModelChoice | null): MessageDto {
  return {
    id: tempId(),
    role,
    content,
    provider: role === "assistant" ? (choice?.provider ?? null) : null,
    model: role === "assistant" ? (choice?.model ?? null) : null,
    status: role === "assistant" ? "streaming" : "complete",
    error: null,
    inputTokens: null,
    outputTokens: null,
    latencyMs: null,
    createdAt: new Date().toISOString(),
  };
}

export function ChatApp({ initialId }: { initialId: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const { ready, user, providers, preferences, setPreferences, ensureSession, setUser } = useApp();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(initialId);
  const [detail, setDetail] = useState<Omit<ConversationDetail, "messages"> | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [detailLoading, setDetailLoading] = useState(Boolean(initialId));
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ConversationSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [atBottom, setAtBottom] = useState(true);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef(activeId);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const connected = useMemo(() => providers.filter((p) => p.connected && p.status !== "invalid"), [providers]);
  const defaultChoice: ModelChoice | null =
    preferences?.defaultProvider && preferences.defaultModel
      ? { provider: preferences.defaultProvider as ModelChoice["provider"], model: preferences.defaultModel }
      : null;

  /* ---------------- session bootstrap ---------------- */
  useEffect(() => {
    if (ready && !user) ensureSession().catch((err) => toast(errorMessage(err), "error"));
  }, [ready, user, ensureSession, toast]);

  /* ---------------- model choice ---------------- */
  const [picked, setPicked] = useState<ModelChoice | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return JSON.parse(localStorage.getItem("jc-last-model") ?? "null") as ModelChoice | null;
    } catch {
      return null;
    }
  });
  const choice = useMemo<ModelChoice | null>(() => {
    const valid = (c: ModelChoice | null): c is ModelChoice => !!c && connected.some((p) => p.provider === c.provider);
    if (valid(picked)) return picked;
    if (valid(defaultChoice)) return defaultChoice;
    const first = connected[0];
    return first ? { provider: first.provider, model: first.models[0]?.id ?? "" } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, connected, preferences?.defaultProvider, preferences?.defaultModel]);

  const pickModel = (c: ModelChoice) => {
    setPicked(c);
    localStorage.setItem("jc-last-model", JSON.stringify(c));
  };

  const setDefaultModel = async (c: ModelChoice) => {
    try {
      const res = await api<{ preferences: Preferences }>("/api/preferences", { method: "PATCH", json: { defaultProvider: c.provider, defaultModel: c.model } });
      setPreferences(res.preferences);
      toast("Default model updated.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const modelLabel = useCallback(
    (provider: string | null, model: string | null) => providers.find((p) => p.provider === provider)?.models.find((m) => m.id === model)?.label ?? model ?? "",
    [providers],
  );

  /* ---------------- conversation list ---------------- */
  const loadList = useCallback(async () => {
    if (!user) return;
    try {
      const params = new URLSearchParams({ q: query, archived: String(showArchived) });
      const res = await api<{ conversations: ConversationSummary[] }>(`/api/conversations?${params}`);
      setConversations(res.conversations);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setListLoading(false);
    }
  }, [user, query, showArchived, toast]);

  useEffect(() => {
    const t = setTimeout(loadList, query ? 250 : 0);
    return () => clearTimeout(t);
  }, [loadList, query]);

  /* ---------------- conversation detail ---------------- */
  const openConversation = useCallback(
    async (id: string | null, push = true) => {
      abortRef.current?.abort();
      setActiveId(id);
      setSidebarOpen(false);
      setDraft("");
      if (push) window.history.pushState(null, "", id ? `/chat/${id}` : "/chat");
      if (!id) {
        setDetail(null);
        setMessages([]);
        setDetailLoading(false);
        return;
      }
      setDetailLoading(true);
      try {
        const res = await api<{ conversation: ConversationDetail }>(`/api/conversations/${id}`);
        if (activeIdRef.current !== id) return;
        const { messages: msgs, ...meta } = res.conversation;
        setDetail(meta);
        setMessages(msgs);
        const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant" && m.provider);
        if (lastAssistant && connected.some((p) => p.provider === lastAssistant.provider)) {
          setPicked({ provider: lastAssistant.provider as ModelChoice["provider"], model: lastAssistant.model! });
        }
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 404) {
          toast("That conversation does not exist or you do not have access to it.", "error");
          window.history.replaceState(null, "", "/chat");
          setActiveId(null);
          setMessages([]);
          setDetail(null);
        } else toast(errorMessage(err), "error");
      } finally {
        setDetailLoading(false);
      }
    },
    [connected, toast, setPicked],
  );

  useEffect(() => {
    if (!user || !initialId) return;
    const t = setTimeout(() => openConversation(initialId, false), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    const onPop = () => {
      const match = /^\/chat\/([0-9a-f-]{36})$/.exec(window.location.pathname);
      openConversation(match ? match[1] : null, false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openConversation]);

  /* ---------------- scrolling ---------------- */
  useEffect(() => {
    if (atBottom) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, atBottom]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  /* ---------------- chat turn ---------------- */
  const runTurn = async (mode: "send" | "regenerate" | "edit", content?: string, messageId?: string) => {
    if (!choice || !choice.model) {
      toast("Connect a provider and choose a model first.", "error");
      return;
    }
    if (streamingId) return;
    const snapshot = messages;
    const placeholder = blankMessage("assistant", "", choice);
    let next: MessageDto[];
    if (mode === "send") next = [...messages, blankMessage("user", content!), placeholder];
    else if (mode === "edit") {
      const idx = messages.findIndex((m) => m.id === messageId);
      next = [...messages.slice(0, idx), { ...messages[idx], content: content! }, placeholder];
    } else {
      const lastUser = messages.map((m) => m.role).lastIndexOf("user");
      next = [...messages.slice(0, lastUser + 1), placeholder];
    }
    setMessages(next);
    setStreamingId(placeholder.id);
    setAtBottom(true);
    if (mode === "send") setDraft("");

    const controller = new AbortController();
    abortRef.current = controller;
    let assistantId = placeholder.id;
    let convId = activeId;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: activeId ?? undefined, provider: choice.provider, model: choice.model, mode, content, messageId }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new ApiClientError(res.status, body.error?.code ?? "http_error", body.error?.message ?? "Request failed.");
      }
      for await (const evt of readNdjson<ChatEvent>(res)) {
        if (evt.type === "start") {
          assistantId = evt.assistantMessage.id;
          if (!convId) {
            convId = evt.conversationId;
            setActiveId(convId);
            window.history.replaceState(null, "", `/chat/${convId}`);
            setDetail({ id: convId, title: evt.title, archived: false, createdAt: evt.assistantMessage.createdAt, updatedAt: evt.assistantMessage.createdAt, lastMessageAt: evt.assistantMessage.createdAt, systemPrompt: "", temperature: null });
          }
          setMessages((ms) =>
            ms.map((m) => {
              if (m.id === placeholder.id) return evt.assistantMessage;
              if (evt.userMessage && m.role === "user" && (m.id.startsWith("temp-") || m.id === evt.userMessage.id)) return evt.userMessage;
              return m;
            }),
          );
          setStreamingId(evt.assistantMessage.id);
        } else if (evt.type === "delta") {
          setMessages((ms) => ms.map((m) => (m.id === assistantId ? { ...m, content: m.content + evt.text } : m)));
        } else if (evt.type === "done" || evt.type === "error") {
          setMessages((ms) => ms.map((m) => (m.id === assistantId ? evt.message : m)));
          if (evt.type === "error" && evt.code === "invalid_key") toast("Your API key was rejected. Update it in Settings → Providers.", "error");
        } else if (evt.type === "title") {
          setDetail((d) => (d && d.id === evt.conversationId ? { ...d, title: evt.title } : d));
          setConversations((cs) => cs.map((c) => (c.id === evt.conversationId ? { ...c, title: evt.title } : c)));
        }
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setMessages((ms) => ms.map((m) => (m.id === assistantId && m.status === "streaming" ? { ...m, status: "stopped" } : m)));
      } else if (err instanceof ApiClientError) {
        toast(err.message, "error");
        if (convId) await openConversation(convId, false);
        else {
          setMessages(snapshot);
          if (mode === "send") setDraft(content ?? "");
        }
        if (err.status === 401) setUser(null);
      } else {
        toast("The connection was interrupted. Your conversation has been saved; please retry.", "error");
        if (convId) await openConversation(convId, false);
      }
    } finally {
      setStreamingId(null);
      abortRef.current = null;
      loadList();
    }
  };

  const stop = () => abortRef.current?.abort();

  /* ---------------- conversation actions ---------------- */
  const archive = async (c: ConversationSummary) => {
    try {
      await api(`/api/conversations/${c.id}`, { method: "PATCH", json: { archived: !c.archived } });
      toast(c.archived ? "Conversation restored." : "Conversation archived.", "success");
      if (c.id === activeId && !c.archived) openConversation(null);
      loadList();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const exportConv = (c: ConversationSummary, format: "md" | "json") => {
    const a = document.createElement("a");
    a.href = `/api/conversations/${c.id}/export?format=${format}`;
    a.click();
  };

  const signOut = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    router.push("/login");
  };

  const lastAssistantIdx = messages.map((m) => m.role).lastIndexOf("assistant");
  const lastUserIdx = messages.map((m) => m.role).lastIndexOf("user");
  const noProviders = providers.length > 0 && connected.length === 0;
  const title = detail?.title ?? "New chat";

  const sidebar = (
    <Sidebar
      conversations={conversations}
      activeId={activeId}
      loading={listLoading}
      query={query}
      onQuery={setQuery}
      showArchived={showArchived}
      onToggleArchived={() => setShowArchived((s) => !s)}
      onSelect={(id) => openConversation(id)}
      onNew={() => openConversation(null)}
      onRename={setRenameTarget}
      onArchive={archive}
      onDelete={setDeleteTarget}
      onExport={exportConv}
      onSignOut={signOut}
      onClose={() => setSidebarOpen(false)}
    />
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      <div className="hidden w-72 shrink-0 border-r border-border md:block">{sidebar}</div>
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/40" onClick={() => setSidebarOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[85%] max-w-80 animate-slide-up border-r border-border shadow-2xl">{sidebar}</div>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-20 flex items-center gap-2 border-b border-border bg-surface/80 px-3 py-2.5 backdrop-blur sm:px-5">
          <button aria-label="Open sidebar" onClick={() => setSidebarOpen(true)} className="rounded-lg p-2 text-muted hover:bg-surface-2 md:hidden">
            <MenuIcon className="size-5" />
          </button>
          <ModelPicker providers={providers} value={choice} onChange={pickModel} onSetDefault={setDefaultModel} defaultChoice={defaultChoice} />
          <h1 className="ml-1 hidden min-w-0 flex-1 truncate text-sm font-medium text-muted lg:block" data-testid="conversation-title">
            {title}
          </h1>
          <div className="ml-auto flex items-center gap-1">
            {activeId && (
              <button aria-label="Conversation settings" title="Conversation settings" onClick={() => setSettingsOpen(true)} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text">
                <SlidersHorizontal className="size-4" />
              </button>
            )}
          </div>
        </header>

        <div ref={scrollRef} onScroll={onScroll} className="relative flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
            {detailLoading ? (
              <div className="flex justify-center py-20">
                <Spinner />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center pt-[10vh] text-center">
                <div className="grid size-14 animate-slide-up place-items-center rounded-2xl bg-gradient-to-br from-brand to-[#5aa2ff] text-white shadow-lg shadow-brand/30">
                  <Sparkles className="size-7" />
                </div>
                <h2 className="mt-5 text-2xl font-semibold tracking-tight">How can I help{user && !user.isGuest ? `, ${user.displayName.split(" ")[0]}` : ""}?</h2>
                {noProviders ? (
                  <div className="mt-6 max-w-md rounded-2xl border border-border bg-surface p-6 text-left shadow-sm">
                    <div className="flex items-center gap-2 font-medium">
                      <KeyRound className="size-4 text-brand" /> Connect your first AI provider
                    </div>
                    <p className="mt-1.5 text-sm text-muted">
                      JoeChatbot uses your own API key from OpenAI, Anthropic or Google. The guided setup shows you where to get one and keeps it encrypted.
                    </p>
                    <Link href="/settings/providers" className="mt-4 inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-medium text-white hover:bg-brand-strong" data-testid="connect-provider-cta">
                      Start guided setup
                    </Link>
                  </div>
                ) : (
                  <div className="mt-8 grid w-full gap-2.5 sm:grid-cols-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => runTurn("send", s)}
                        className="rounded-2xl border border-border bg-surface p-4 text-left text-sm text-muted transition hover:-translate-y-0.5 hover:border-brand/40 hover:text-text hover:shadow-md"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-6" data-testid="messages">
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <UserMessage key={m.id} message={m} canEdit={!streamingId && !m.id.startsWith("temp-")} onEdit={(content) => runTurn("edit", content, m.id)} />
                  ) : (
                    <AssistantMessage
                      key={m.id}
                      message={m}
                      streaming={m.id === streamingId}
                      isLast={i === lastAssistantIdx && i > lastUserIdx && !streamingId}
                      modelLabel={modelLabel(m.provider, m.model)}
                      onRegenerate={() => runTurn("regenerate")}
                    />
                  ),
                )}
              </div>
            )}
          </div>
          {!atBottom && messages.length > 0 && (
            <button
              aria-label="Scroll to latest"
              onClick={() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })}
              className="sticky bottom-3 left-1/2 mx-auto flex size-9 -translate-x-1/2 animate-fade-in items-center justify-center rounded-full border border-border bg-surface shadow-md"
            >
              <ArrowDown className="size-4" />
            </button>
          )}
        </div>

        <div className="mx-auto w-full max-w-3xl px-3 pb-3 sm:px-6 sm:pb-5">
          <Composer
            value={draft}
            onChange={setDraft}
            onSend={() => runTurn("send", draft)}
            onStop={stop}
            streaming={!!streamingId}
            disabled={!choice || noProviders}
            sendOnEnter={preferences?.sendOnEnter ?? true}
            placeholder={noProviders ? "Connect a provider to start chatting" : `Message ${modelLabel(choice?.provider ?? null, choice?.model ?? null) || "JoeChatbot"}`}
          />
          <p className="mt-2 text-center text-[11px] text-muted">AI responses can be inaccurate. Your API keys stay encrypted on the server.</p>
        </div>
      </main>

      <RenameModal
        key={renameTarget?.id ?? "none"}
        target={renameTarget}
        onClose={() => setRenameTarget(null)}
        onSaved={(c) => {
          setConversations((cs) => cs.map((x) => (x.id === c.id ? { ...x, title: c.title } : x)));
          if (detail?.id === c.id) setDetail({ ...detail, title: c.title });
        }}
      />
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete conversation?">
        <p className="text-sm text-muted">
          “{deleteTarget?.title}” and all of its messages will be permanently deleted. This cannot be undone. Consider exporting it first.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            data-testid="confirm-delete"
            onClick={async () => {
              const c = deleteTarget!;
              setDeleteTarget(null);
              try {
                await api(`/api/conversations/${c.id}`, { method: "DELETE" });
                toast("Conversation deleted.", "success");
                if (c.id === activeId) openConversation(null);
                loadList();
              } catch (err) {
                toast(errorMessage(err), "error");
              }
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
      {detail && (
        <ConversationSettings
          key={`${detail.id}-${settingsOpen}`}
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          detail={detail}
          onSaved={(d) => setDetail((cur) => (cur ? { ...cur, ...d } : cur))}
        />
      )}
    </div>
  );
}

function RenameModal({ target, onClose, onSaved }: { target: ConversationSummary | null; onClose: () => void; onSaved: (c: ConversationSummary) => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(target?.title ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={!!target} onClose={onClose} title="Rename conversation">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const res = await api<{ conversation: ConversationSummary }>(`/api/conversations/${target!.id}`, { method: "PATCH", json: { title } });
            onSaved(res.conversation);
            onClose();
          } catch (err) {
            toast(errorMessage(err), "error");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Title" htmlFor="rename-title">
          <Input id="rename-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!title.trim()}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ConversationSettings({
  open,
  onClose,
  detail,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  detail: Omit<ConversationDetail, "messages">;
  onSaved: (d: { systemPrompt: string; temperature: number | null }) => void;
}) {
  const toast = useToast();
  const [systemPrompt, setSystemPrompt] = useState(detail.systemPrompt);
  const [useDefault, setUseDefault] = useState(detail.temperature == null);
  const [temperature, setTemperature] = useState(detail.temperature ?? 0.7);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Conversation settings">
      <div className="space-y-5">
        <Field label="Custom instructions" htmlFor="system-prompt" hint="Applied to every model in this conversation, for example a tone or a role.">
          <textarea
            id="system-prompt"
            value={systemPrompt}
            maxLength={8000}
            onChange={(e) => setSystemPrompt(e.target.value)}
            className="min-h-28 w-full rounded-xl border border-border bg-surface p-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
            placeholder="e.g. Answer concisely and explain like I am new to programming."
          />
        </Field>
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="temperature" className="text-sm font-medium">
              Creativity (temperature)
            </label>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={useDefault} onChange={(e) => setUseDefault(e.target.checked)} /> Model default
            </label>
          </div>
          <input
            id="temperature"
            type="range"
            min={0}
            max={2}
            step={0.1}
            disabled={useDefault}
            value={temperature}
            onChange={(e) => setTemperature(Number(e.target.value))}
            className="mt-2 w-full accent-[var(--brand)] disabled:opacity-40"
          />
          <div className="flex justify-between text-[11px] text-muted">
            <span>Precise</span>
            <span>{useDefault ? "default" : temperature.toFixed(1)}</span>
            <span>Creative</span>
          </div>
          <p className="mt-1 text-[11px] text-muted">Some reasoning models ignore temperature; Anthropic caps it at 1.0.</p>
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const t = useDefault ? null : temperature;
              await api(`/api/conversations/${detail.id}`, { method: "PATCH", json: { systemPrompt, temperature: t } });
              onSaved({ systemPrompt, temperature: t });
              toast("Settings saved.", "success");
              onClose();
            } catch (err) {
              toast(errorMessage(err), "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          Save
        </Button>
      </div>
    </Modal>
  );
}
