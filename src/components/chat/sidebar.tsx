"use client";

import Link from "next/link";
import { useState } from "react";
import clsx from "clsx";
import { Archive, ArchiveRestore, Download, FileJson, LogOut, Monitor, Moon, MoreHorizontal, Pencil, Plus, Search, Settings, Shield, Sun, Trash2, X, UserRound } from "lucide-react";
import type { ConversationSummary } from "@/lib/client/types";
import { groupByDate } from "@/lib/client/format";
import { useApp } from "../providers";
import { Menu } from "../ui/menu";
import { Logo } from "../ui/primitives";

export function Sidebar({
  conversations,
  activeId,
  loading,
  query,
  onQuery,
  showArchived,
  onToggleArchived,
  onSelect,
  onNew,
  onRename,
  onArchive,
  onDelete,
  onExport,
  onSignOut,
  onClose,
}: {
  conversations: ConversationSummary[];
  activeId: string | null;
  loading: boolean;
  query: string;
  onQuery: (q: string) => void;
  showArchived: boolean;
  onToggleArchived: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (c: ConversationSummary) => void;
  onArchive: (c: ConversationSummary) => void;
  onDelete: (c: ConversationSummary) => void;
  onExport: (c: ConversationSummary, format: "md" | "json") => void;
  onSignOut: () => void;
  onClose?: () => void;
}) {
  const { user, theme, setTheme } = useApp();
  const [focused, setFocused] = useState(false);
  const groups = groupByDate(conversations);
  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;

  return (
    <aside className="flex h-full w-full flex-col bg-surface">
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <Link href="/" aria-label="JoeChatbot home">
          <Logo />
        </Link>
        {onClose && (
          <button aria-label="Close sidebar" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 md:hidden">
            <X className="size-5" />
          </button>
        )}
      </div>
      <div className="space-y-2 px-3">
        <button
          type="button"
          onClick={onNew}
          data-testid="new-chat"
          className="flex w-full items-center gap-2 rounded-xl bg-brand px-3.5 py-2.5 text-sm font-medium text-white shadow-sm shadow-brand/25 transition hover:bg-brand-strong active:scale-[0.99]"
        >
          <Plus className="size-4" /> New chat
        </button>
        <div className={clsx("flex items-center gap-2 rounded-xl border bg-bg px-3 transition", focused ? "border-brand/60" : "border-border")}>
          <Search className="size-4 text-muted" />
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            data-testid="search"
            className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted"
          />
          {query && (
            <button aria-label="Clear search" onClick={() => onQuery("")} className="text-muted hover:text-text">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      <nav className="mt-3 flex-1 overflow-y-auto px-2 pb-3" aria-label="Conversations">
        <button
          type="button"
          onClick={onToggleArchived}
          className="mb-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text"
        >
          {showArchived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
          {showArchived ? "Back to recent chats" : "View archived"}
        </button>
        {loading && !conversations.length ? (
          <div className="space-y-2 px-2 pt-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-8 animate-pulse-soft rounded-lg bg-surface-2" />
            ))}
          </div>
        ) : !conversations.length ? (
          <p className="px-3 pt-4 text-sm text-muted">{query ? "No conversations match your search." : showArchived ? "No archived conversations." : "No conversations yet. Start a new chat!"}</p>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="mt-2">
              <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{g.label}</div>
              <ul className="space-y-0.5">
                {g.items.map((c) => (
                  <li key={c.id}>
                    <div
                      className={clsx(
                        "group flex items-center gap-1 rounded-lg pr-1 transition",
                        c.id === activeId ? "bg-brand-soft text-brand" : "hover:bg-surface-2",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onSelect(c.id)}
                        className="min-w-0 flex-1 px-2.5 py-2 text-left text-sm"
                        aria-current={c.id === activeId ? "page" : undefined}
                        data-testid="conversation-item"
                      >
                        <span className="block truncate">{c.title}</span>
                        {c.snippet && <span className="mt-0.5 block truncate text-xs text-muted">{c.snippet}</span>}
                      </button>
                      <div className="opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
                        <Menu
                          label={`Actions for ${c.title}`}
                          trigger={<MoreHorizontal className="size-4" />}
                          items={[
                            { label: "Rename", icon: Pencil, onSelect: () => onRename(c) },
                            { label: c.archived ? "Unarchive" : "Archive", icon: c.archived ? ArchiveRestore : Archive, onSelect: () => onArchive(c) },
                            { label: "Export Markdown", icon: Download, onSelect: () => onExport(c, "md") },
                            { label: "Export JSON", icon: FileJson, onSelect: () => onExport(c, "json") },
                            { label: "Delete", icon: Trash2, onSelect: () => onDelete(c), danger: true },
                          ]}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </nav>

      <div className="border-t border-border p-3">
        {user?.isGuest && (
          <Link href="/register" className="mb-2 block rounded-xl bg-brand-soft px-3 py-2.5 text-xs text-brand hover:opacity-90">
            <span className="font-semibold">Guest mode.</span> Chats live only in this browser and are removed after 30 days of inactivity. Create a free account to keep them.
          </Link>
        )}
        <div className="flex items-center gap-2">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-semibold text-brand">
            {user?.isGuest ? <UserRound className="size-4" /> : (user?.displayName?.[0] ?? "?").toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{user?.isGuest ? "Guest" : user?.displayName}</div>
            <div className="truncate text-xs text-muted">{user?.isGuest ? "Not signed in" : user?.email}</div>
          </div>
          <button
            type="button"
            aria-label={`Theme: ${theme}. Click to change`}
            title={`Theme: ${theme}`}
            onClick={() => setTheme(theme === "system" ? "light" : theme === "light" ? "dark" : "system")}
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text"
          >
            <ThemeIcon className="size-4" />
          </button>
          {user?.role === "admin" && (
            <Link href="/admin" aria-label="Admin dashboard" title="Admin" className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text">
              <Shield className="size-4" />
            </Link>
          )}
          <Link href="/settings" aria-label="Settings" title="Settings" className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" data-testid="settings-link">
            <Settings className="size-4" />
          </Link>
          {!user?.isGuest && (
            <button type="button" aria-label="Sign out" title="Sign out" onClick={onSignOut} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text">
              <LogOut className="size-4" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
