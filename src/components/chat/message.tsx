"use client";

import { useState } from "react";
import clsx from "clsx";
import { AlertCircle, Check, Copy, Pencil, RefreshCw, RotateCcw, Sparkles } from "lucide-react";
import type { MessageDto } from "@/lib/client/types";
import { providerLabel } from "@/lib/client/format";
import { Markdown } from "./markdown";
import { Button } from "../ui/primitives";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy message"
      title="Copy"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-text"
    >
      {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
    </button>
  );
}

export function UserMessage({ message, canEdit, onEdit }: { message: MessageDto; canEdit: boolean; onEdit: (content: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  if (editing) {
    return (
      <div className="ml-auto w-full max-w-[85%] animate-fade-in">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Edit message"
          className="min-h-24 w-full rounded-2xl border border-brand/50 bg-surface p-3 text-sm outline-none focus:ring-4 focus:ring-brand/10"
          autoFocus
        />
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!draft.trim()}
            onClick={() => {
              setEditing(false);
              onEdit(draft);
            }}
          >
            Save & resend
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="group ml-auto flex max-w-[85%] animate-slide-up flex-col items-end" data-testid="user-message">
      <div className="rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[0.95rem] whitespace-pre-wrap text-white shadow-sm shadow-brand/20">{message.content}</div>
      <div className="mt-1 flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        <CopyButton text={message.content} />
        {canEdit && (
          <button
            type="button"
            aria-label="Edit message"
            title="Edit and resend"
            onClick={() => {
              setDraft(message.content);
              setEditing(true);
            }}
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-text"
          >
            <Pencil className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function AssistantMessage({
  message,
  streaming,
  isLast,
  modelLabel,
  onRegenerate,
}: {
  message: MessageDto;
  streaming: boolean;
  isLast: boolean;
  modelLabel: string;
  onRegenerate: () => void;
}) {
  const pending = streaming && !message.content;
  return (
    <div className="group flex animate-slide-up gap-3" data-testid="assistant-message">
      <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand to-[#5aa2ff] text-white shadow-sm shadow-brand/30">
        <Sparkles className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand" data-testid="model-badge">
            {providerLabel(message.provider)} · {modelLabel}
          </span>
          {message.status === "stopped" && <span className="text-warning">Stopped</span>}
          {message.latencyMs != null && !streaming && message.status !== "error" && <span>{(message.latencyMs / 1000).toFixed(1)}s</span>}
          {message.outputTokens != null && !streaming && (
            <span title="Input / output tokens reported by the provider">
              {message.inputTokens ?? "?"} → {message.outputTokens} tokens
            </span>
          )}
        </div>
        {pending ? (
          <div className="flex items-center gap-1.5 py-2" aria-label="Generating response">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-2 animate-pulse-soft rounded-full bg-brand" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        ) : (
          <div className={clsx(streaming && "typing-caret")}>
            {message.content && <Markdown content={message.content} />}
          </div>
        )}
        {message.status === "error" && (
          <div role="alert" className="mt-2 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/8 px-3 py-2.5 text-sm text-danger" data-testid="message-error">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="flex-1">{message.error ?? "The request failed."}</div>
            {isLast && (
              <button type="button" onClick={onRegenerate} className="inline-flex shrink-0 items-center gap-1 font-medium hover:underline">
                <RotateCcw className="size-3.5" /> Retry
              </button>
            )}
          </div>
        )}
        {!streaming && (
          <div className="mt-1 flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 max-sm:opacity-100">
            {message.content && <CopyButton text={message.content} />}
            {isLast && message.status !== "error" && (
              <button
                type="button"
                aria-label="Regenerate response"
                title="Regenerate with the selected model"
                onClick={onRegenerate}
                className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-text"
              >
                <RefreshCw className="size-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
