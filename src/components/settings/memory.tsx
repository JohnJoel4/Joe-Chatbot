"use client";

import { useEffect, useState } from "react";
import { Brain, Pencil, Trash2 } from "lucide-react";
import { api, errorMessage } from "@/lib/client/api";
import type { MemoryDto, Preferences } from "@/lib/client/types";
import { useApp } from "../providers";
import { useToast } from "../ui/toast";
import { Button, Input, Spinner, Switch } from "../ui/primitives";
import { Card, PageHeader } from "./shell";

export function MemorySettings() {
  const { preferences, setPreferences } = useApp();
  const toast = useToast();
  const [memories, setMemories] = useState<MemoryDto[] | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);

  useEffect(() => {
    api<{ memories: MemoryDto[] }>("/api/memories").then((r) => setMemories(r.memories)).catch((e) => toast(errorMessage(e), "error"));
  }, [toast]);

  const run = async <T,>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Memory" description="Facts you save here are shared with every model as background context. You decide what is remembered." />
      <Card>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Brain className="mt-0.5 size-5 text-brand" />
            <div>
              <h2 className="font-semibold">Use memory in conversations</h2>
              <p className="mt-1 text-sm text-muted">Turn off to stop sending any saved memories to providers. Your list is kept.</p>
            </div>
          </div>
          <Switch
            id="memory-enabled"
            label="Use memory"
            checked={preferences?.memoryEnabled ?? true}
            onChange={(v) =>
              run(async () => {
                const r = await api<{ preferences: Preferences }>("/api/preferences", { method: "PATCH", json: { memoryEnabled: v } });
                setPreferences(r.preferences);
              })
            }
          />
        </div>
      </Card>
      <Card>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => api<{ memory: MemoryDto }>("/api/memories", { method: "POST", json: { content: draft } }));
            if (r) {
              setMemories((m) => [...(m ?? []), r.memory]);
              setDraft("");
            }
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. I write TypeScript and prefer concise answers" aria-label="New memory" maxLength={1000} />
          <Button type="submit" disabled={!draft.trim()}>
            Remember
          </Button>
        </form>
        <div className="mt-5 divide-y divide-border">
          {memories === null ? (
            <div className="flex justify-center py-6"><Spinner /></div>
          ) : memories.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Nothing saved yet.</p>
          ) : (
            memories.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-3">
                {editing?.id === m.id ? (
                  <form
                    className="flex flex-1 gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const r = await run(() => api<{ memory: MemoryDto }>(`/api/memories/${m.id}`, { method: "PATCH", json: { content: editing.content } }));
                      if (r) {
                        setMemories((ms) => ms!.map((x) => (x.id === m.id ? r.memory : x)));
                        setEditing(null);
                      }
                    }}
                  >
                    <Input value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} aria-label="Edit memory" autoFocus />
                    <Button type="submit" size="sm">Save</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
                  </form>
                ) : (
                  <>
                    <Switch
                      id={`mem-${m.id}`}
                      label={m.enabled ? "Disable memory" : "Enable memory"}
                      checked={m.enabled}
                      onChange={async (v) => {
                        const r = await run(() => api<{ memory: MemoryDto }>(`/api/memories/${m.id}`, { method: "PATCH", json: { enabled: v } }));
                        if (r) setMemories((ms) => ms!.map((x) => (x.id === m.id ? r.memory : x)));
                      }}
                    />
                    <p className={`flex-1 text-sm ${m.enabled ? "" : "text-muted line-through"}`}>{m.content}</p>
                    <button aria-label="Edit memory" className="rounded-lg p-1.5 text-muted hover:bg-surface-2" onClick={() => setEditing({ id: m.id, content: m.content })}>
                      <Pencil className="size-4" />
                    </button>
                    <button
                      aria-label="Delete memory"
                      className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-danger"
                      onClick={async () => {
                        const r = await run(() => api(`/api/memories/${m.id}`, { method: "DELETE" }));
                        if (r) setMemories((ms) => ms!.filter((x) => x.id !== m.id));
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
