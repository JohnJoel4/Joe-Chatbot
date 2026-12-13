"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { Activity, ArrowLeft, Database, RefreshCw, ShieldAlert, Users } from "lucide-react";
import { api, errorMessage, ApiClientError } from "@/lib/client/api";
import { formatNumber, formatUsd, providerLabel } from "@/lib/client/format";
import { useApp } from "./providers";
import { useToast } from "./ui/toast";
import { Badge, Button, Input, Logo, Spinner } from "./ui/primitives";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Overview = any;
type AdminUser = any;

export function AdminDashboard() {
  const { ready, user } = useApp();
  const toast = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState("");
  const [denied, setDenied] = useState(false);

  const load = useCallback(async () => {
    try {
      const [o, u] = await Promise.all([api<Overview>("/api/admin/overview"), api<{ users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(q)}`)]);
      setData(o);
      setUsers(u.users);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) setDenied(true);
      else toast(errorMessage(err), "error");
    }
  }, [q, toast]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [ready, load, q]);

  if (denied || (ready && user && user.role !== "admin")) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
        <ShieldAlert className="size-10 text-danger" />
        <h1 className="text-xl font-semibold">Administrator access required</h1>
        <p className="text-sm text-muted">This area is restricted to administrators.</p>
        <Link href="/chat" className="text-sm font-medium text-brand hover:underline">Back to chat</Link>
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link href="/chat" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-text">
            <ArrowLeft className="size-4" /> Back to chat
          </Link>
          <Badge tone="brand">Admin</Badge>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={load} aria-label="Refresh"><RefreshCw className="size-4" /></Button>
            <Logo />
          </div>
        </div>
      </header>
      {!data ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : (
        <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
          <p className="text-sm text-muted">Aggregate metadata only. API keys and conversation contents are never shown here.</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Registered users", data.users.registered, Users],
              ["Guests", data.users.guests, Users],
              ["Active (24h)", data.users.active_24h, Activity],
              ["Messages (24h)", data.activity.messages_24h, Activity],
            ].map(([label, value, Icon]: any) => (
              <div key={label} className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex items-center gap-1.5 text-xs text-muted"><Icon className="size-3.5" /> {label}</div>
                <div className="mt-1 text-2xl font-semibold">{formatNumber(value)}</div>
              </div>
            ))}
          </div>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="font-semibold">Provider health (7 days)</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr><th className="py-2">Provider</th><th>Status</th><th>Requests</th><th>Failures</th><th>Avg latency</th><th>Tokens in / out</th><th className="text-right">Est. cost</th><th className="pl-6">Last failure</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.providers.map((p: any) => (
                    <tr key={p.provider}>
                      <td className="py-2.5 font-medium">{providerLabel(p.provider)}</td>
                      <td><Badge tone={p.health === "healthy" ? "success" : p.health === "warning" ? "warning" : p.health === "degraded" ? "danger" : "neutral"}>{p.health}</Badge></td>
                      <td>{formatNumber(p.requests)}</td>
                      <td className={clsx(p.failures && "text-danger")}>{p.failures}</td>
                      <td>{p.avg_latency_ms != null ? `${(p.avg_latency_ms / 1000).toFixed(1)}s` : "—"}</td>
                      <td>{formatNumber(p.input_tokens)} / {formatNumber(p.output_tokens)}</td>
                      <td className="text-right">{formatUsd(p.estimated_cost_usd)}</td>
                      <td className="pl-6 text-muted">{p.last_failure_at ? new Date(p.last_failure_at).toLocaleString() : "—"}</td>
                    </tr>
                  ))}
                  {!data.providers.length && <tr><td colSpan={8} className="py-4 text-center text-muted">No provider traffic yet.</td></tr>}
                </tbody>
              </table>
            </div>
            {data.errorCodes.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {data.errorCodes.map((e: any) => (
                  <Badge key={`${e.provider}-${e.error_code}`} tone="danger">{providerLabel(e.provider)} · {e.error_code} × {e.count}</Badge>
                ))}
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-surface p-5">
              <h2 className="flex items-center gap-2 font-semibold"><Database className="size-4 text-brand" /> System health</h2>
              <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm">
                <dt className="text-muted">Database latency</dt><dd>{data.system.dbLatencyMs} ms</dd>
                <dt className="text-muted">Runtime</dt><dd>Node {data.system.node}</dd>
                <dt className="text-muted">Region</dt><dd>{data.system.region}</dd>
                <dt className="text-muted">Build</dt><dd className="font-mono">{data.system.commit ?? "local"}</dd>
                <dt className="text-muted">Conversations</dt><dd>{formatNumber(data.activity.conversations)}</dd>
                <dt className="text-muted">Messages</dt><dd>{formatNumber(data.activity.messages)}</dd>
                <dt className="text-muted">Suspended users</dt><dd>{data.users.suspended}</dd>
              </dl>
            </section>
            <section className="rounded-2xl border border-border bg-surface p-5">
              <h2 className="flex items-center gap-2 font-semibold"><ShieldAlert className="size-4 text-brand" /> Security & abuse (24h)</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.security.length ? data.security.map((s: any) => <Badge key={s.event} tone={s.event.includes("fail") || s.event.includes("rate") || s.event.includes("lock") ? "warning" : "neutral"}>{s.event} × {s.count}</Badge>) : <span className="text-sm text-muted">No events.</span>}
              </div>
              <ul className="mt-4 max-h-56 divide-y divide-border overflow-y-auto text-xs">
                {data.recentSecurity.map((s: any, i: number) => (
                  <li key={i} className="flex justify-between gap-2 py-1.5">
                    <span className="font-medium">{s.event}</span>
                    <span className="truncate font-mono text-muted" title="Salted IP hash">{s.ip_hash ? s.ip_hash.slice(0, 10) : "—"}</span>
                    <span className="text-muted">{new Date(s.created_at).toLocaleTimeString()}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">Users</h2>
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email or name" aria-label="Search users" className="max-w-xs" />
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr><th className="py-2">User</th><th>Type</th><th>Providers</th><th>Chats</th><th>Requests</th><th>Last seen</th><th>Status</th><th></th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5"><div className="font-medium">{u.is_guest ? "Guest" : u.display_name}</div><div className="text-xs text-muted">{u.email ?? u.id.slice(0, 8)}</div></td>
                      <td>{u.is_guest ? <Badge>guest</Badge> : u.role === "admin" ? <Badge tone="brand">admin</Badge> : <Badge>user</Badge>}</td>
                      <td className="text-xs">{(u.providers ?? []).map(providerLabel).join(", ") || "—"}</td>
                      <td>{u.conversations}</td>
                      <td>{u.requests}</td>
                      <td className="text-xs text-muted">{new Date(u.last_seen_at).toLocaleString()}</td>
                      <td><Badge tone={u.status === "active" ? "success" : "danger"}>{u.status}</Badge></td>
                      <td className="text-right">
                        {!u.is_guest && u.id !== user?.id && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              try {
                                await api(`/api/admin/users/${u.id}`, { method: "PATCH", json: { status: u.status === "active" ? "suspended" : "active" } });
                                toast(u.status === "active" ? "User suspended and signed out." : "User reactivated.", "success");
                                load();
                              } catch (err) {
                                toast(errorMessage(err), "error");
                              }
                            }}
                          >
                            {u.status === "active" ? "Suspend" : "Reactivate"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
