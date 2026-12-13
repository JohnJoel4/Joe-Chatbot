"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import clsx from "clsx";
import { api, errorMessage } from "@/lib/client/api";
import type { Preferences } from "@/lib/client/types";
import { useApp } from "../providers";
import { useToast } from "../ui/toast";
import { Switch } from "../ui/primitives";
import { Card, PageHeader } from "./shell";

export function PreferencesSettings() {
  const { preferences, setPreferences, theme, setTheme, providers } = useApp();
  const toast = useToast();
  const connected = providers.filter((p) => p.connected);

  async function patch(p: Partial<Preferences>) {
    try {
      const res = await api<{ preferences: Preferences }>("/api/preferences", { method: "PATCH", json: p });
      setPreferences(res.preferences);
      toast("Preferences saved.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  const defaultValue = preferences?.defaultProvider && preferences.defaultModel ? `${preferences.defaultProvider}::${preferences.defaultModel}` : "";

  return (
    <div className="space-y-5">
      <PageHeader title="Preferences" description="Personalise how JoeChatbot looks and behaves. Settings sync to your account." />
      <Card>
        <h2 className="font-semibold">Theme</h2>
        <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
          {([
            ["light", "Light", Sun],
            ["dark", "Dark", Moon],
            ["system", "System", Monitor],
          ] as const).map(([value, label, Icon]) => (
            <button
              key={value}
              role="radio"
              aria-checked={theme === value}
              onClick={() => setTheme(value)}
              className={clsx(
                "flex flex-col items-center gap-2 rounded-xl border p-4 text-sm transition",
                theme === value ? "border-brand bg-brand-soft text-brand" : "border-border hover:bg-surface-2",
              )}
            >
              <Icon className="size-5" /> {label}
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <h2 className="font-semibold">Default model</h2>
        <p className="mt-1 text-sm text-muted">Used for new conversations. You can also star a model in the model picker.</p>
        <select
          aria-label="Default model"
          value={defaultValue}
          onChange={(e) => {
            const [provider, model] = e.target.value ? e.target.value.split("::") : [null, null];
            patch({ defaultProvider: provider, defaultModel: model });
          }}
          className="mt-3 h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm"
        >
          <option value="">No default (use last selected)</option>
          {connected.map((p) => (
            <optgroup key={p.provider} label={p.name}>
              {p.models.map((m) => (
                <option key={m.id} value={`${p.provider}::${m.id}`}>
                  {m.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {!connected.length && <p className="mt-2 text-xs text-muted">Connect a provider first to choose a default.</p>}
      </Card>
      <Card>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Send with Enter</h2>
            <p className="mt-1 text-sm text-muted">When off, press the send button to send; Enter adds a new line.</p>
          </div>
          <Switch id="send-on-enter" label="Send with Enter" checked={preferences?.sendOnEnter ?? true} onChange={(v) => patch({ sendOnEnter: v })} />
        </div>
      </Card>
    </div>
  );
}
