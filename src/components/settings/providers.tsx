"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ExternalLink, KeyRound, Lock, RefreshCw, ShieldCheck, Trash2, Wallet, AlertTriangle, CircleDashed } from "lucide-react";
import clsx from "clsx";
import { api, errorMessage, fieldErrors } from "@/lib/client/api";
import type { ProviderStatus } from "@/lib/client/types";
import { useApp, type ProviderWithMeta } from "../providers";
import { useToast } from "../ui/toast";
import { Badge, Button, Field, Input, Modal } from "../ui/primitives";
import { Card, PageHeader } from "./shell";

const STEPS: Record<string, string[]> = {
  openai: [
    "Open the OpenAI API keys page and sign in (or create a free account).",
    "Click “Create new secret key”, give it a name such as JoeChatbot, and copy it. It starts with sk-.",
    "Add a payment method or credit under Billing. OpenAI requires prepaid credit for API use.",
  ],
  anthropic: [
    "Open the Anthropic Console and sign in (or sign up).",
    "Go to Settings → API keys, click “Create key”, and copy it. It starts with sk-ant-.",
    "Add credit under Settings → Billing so requests are not rejected.",
  ],
  gemini: [
    "Open Google AI Studio and sign in with your Google account.",
    "Click “Create API key”, choose or create a Google Cloud project, and copy the key. It starts with AIza.",
    "Gemini has a free tier with lower limits; enable billing in AI Studio for higher limits.",
  ],
  mock: ["Testing only: enter any key that starts with mock- ."],
};

function StatusBadge({ p }: { p: ProviderStatus }) {
  if (!p.connected) return <Badge><CircleDashed className="size-3" /> Not connected</Badge>;
  if (p.status === "valid") return <Badge tone="success"><CheckCircle2 className="size-3" /> Connected</Badge>;
  if (p.status === "invalid") return <Badge tone="danger"><AlertTriangle className="size-3" /> Key rejected</Badge>;
  return <Badge tone="warning"><AlertTriangle className="size-3" /> Saved, not verified</Badge>;
}

function ProviderCard({ p }: { p: ProviderWithMeta }) {
  const { refreshProviders } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(!p.connected);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "check" | "remove" | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("save");
    setError(null);
    try {
      const res = await api<{ provider: ProviderStatus }>(`/api/providers/${p.provider}`, { method: "PUT", json: { apiKey: key } });
      setKey("");
      await refreshProviders();
      if (res.provider.status === "valid") {
        toast(`${p.name} connected. ${res.provider.models.length} models available.`, "success");
        setOpen(false);
      } else toast(`Key saved, but ${p.name} could not be reached to verify it: ${res.provider.lastError ?? "unknown error"}`, "info");
    } catch (err) {
      setError(fieldErrors(err).apiKey ?? errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="transition hover:shadow-md hover:shadow-brand/5">
      <div className="flex flex-wrap items-start gap-3" data-testid={`provider-${p.provider}`}>
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft font-semibold text-brand">{p.name[0]}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{p.name}</h2>
            <StatusBadge p={p} />
          </div>
          <p className="mt-0.5 text-sm text-muted">
            {p.connected ? (
              <>
                Key <span className="font-mono">{p.keyHint}</span> · {p.models.length} models
                {p.lastValidatedAt && <> · checked {new Date(p.lastValidatedAt).toLocaleString()}</>}
              </>
            ) : (
              "Add your API key to chat with these models."
            )}
          </p>
          {p.lastError && p.status !== "valid" && <p className="mt-1 text-sm text-danger">{p.lastError}</p>}
        </div>
        <div className="flex gap-1.5">
          {p.connected && (
            <>
              <Button
                variant="secondary"
                size="sm"
                loading={busy === "check"}
                onClick={async () => {
                  setBusy("check");
                  try {
                    const res = await api<{ provider: ProviderStatus }>(`/api/providers/${p.provider}/validate`, { method: "POST" });
                    await refreshProviders();
                    toast(res.provider.status === "valid" ? `${p.name} key is working.` : res.provider.lastError ?? "Key check failed.", res.provider.status === "valid" ? "success" : "error");
                  } catch (err) {
                    toast(errorMessage(err), "error");
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                <RefreshCw className="size-3.5" /> Re-check
              </Button>
              <Button variant="ghost" size="sm" aria-label={`Remove ${p.name} key`} onClick={() => setConfirmRemove(true)}>
                <Trash2 className="size-4" />
              </Button>
            </>
          )}
          <Button variant={p.connected ? "secondary" : "primary"} size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {p.connected ? "Replace key" : "Add key"} <ChevronDown className={clsx("size-3.5 transition", open && "rotate-180")} />
          </Button>
        </div>
      </div>

      {open && (
        <div className="mt-5 grid animate-slide-up gap-5 border-t border-border pt-5 md:grid-cols-2">
          <ol className="space-y-3 text-sm">
            {STEPS[p.provider].map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-semibold text-white">{i + 1}</span>
                <span className="pt-0.5 text-muted">{s}</span>
              </li>
            ))}
            {p.meta.keyUrl && (
              <li className="flex flex-wrap gap-2 pl-9">
                <a href={p.meta.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                  Get a {p.name} key <ExternalLink className="size-3.5" />
                </a>
                <span className="text-muted">·</span>
                <a href={p.meta.billingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted hover:text-text">
                  Billing <ExternalLink className="size-3.5" />
                </a>
              </li>
            )}
          </ol>
          <form onSubmit={save} className="space-y-3">
            <Field label={`${p.name} API key`} htmlFor={`key-${p.provider}`} error={error ?? undefined} hint="Validated with the provider, then encrypted. It is never shown again.">
              <Input
                id={`key-${p.provider}`}
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={`${p.meta.keyPrefix}…`}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                invalid={!!error}
                data-testid={`key-input-${p.provider}`}
              />
            </Field>
            <Button type="submit" loading={busy === "save"} disabled={key.trim().length < 10} className="w-full" data-testid={`key-save-${p.provider}`}>
              <Lock className="size-4" /> {busy === "save" ? "Validating…" : "Validate & save securely"}
            </Button>
          </form>
        </div>
      )}

      <Modal open={confirmRemove} onClose={() => setConfirmRemove(false)} title={`Remove ${p.name} key?`}>
        <p className="text-sm text-muted">The encrypted key is deleted immediately. Your conversations are kept; you will not be able to use {p.name} models until you add a key again.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy === "remove"}
            onClick={async () => {
              setBusy("remove");
              try {
                await api(`/api/providers/${p.provider}`, { method: "DELETE" });
                await refreshProviders();
                toast(`${p.name} key removed.`, "success");
                setConfirmRemove(false);
                setOpen(true);
              } catch (err) {
                toast(errorMessage(err), "error");
              } finally {
                setBusy(null);
              }
            }}
          >
            Remove key
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

export function ProvidersSettings() {
  const { providers, user } = useApp();
  return (
    <div>
      <PageHeader title="AI providers" description="Connect one or more providers with your own API keys. You can switch between them at any time, even inside a conversation." />
      <Card className="mb-5 bg-gradient-to-br from-brand-soft to-surface">
        <div className="flex items-center gap-2 font-semibold">
          <KeyRound className="size-4 text-brand" /> New to API keys? Here is the short version
        </div>
        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-1.5 font-medium">
              <KeyRound className="size-3.5 text-brand" /> What it is
            </div>
            <p className="mt-1 text-muted">A secret password that lets an app call an AI provider on your behalf. Each provider issues its own.</p>
          </div>
          <div>
            <div className="flex items-center gap-1.5 font-medium">
              <Wallet className="size-3.5 text-brand" /> Why it is needed
            </div>
            <p className="mt-1 text-muted">Usage is billed by the provider to your account, so you pay only for what you use, directly to them.</p>
          </div>
          <div>
            <div className="flex items-center gap-1.5 font-medium">
              <ShieldCheck className="size-3.5 text-brand" /> How we protect it
            </div>
            <p className="mt-1 text-muted">Keys are encrypted (AES-256-GCM), only decrypted on our server for your requests, and never shown back.</p>
          </div>
        </div>
        {user?.isGuest && (
          <p className="mt-4 rounded-xl bg-warning/12 px-3 py-2 text-xs text-warning">
            You are in guest mode. Keys you add are tied to this browser session. Create an account to keep them across devices.
          </p>
        )}
      </Card>
      <div className="space-y-4">
        {providers.map((p) => (
          <ProviderCard key={p.provider} p={p} />
        ))}
      </div>
    </div>
  );
}
