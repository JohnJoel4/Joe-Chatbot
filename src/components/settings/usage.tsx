"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Info } from "lucide-react";
import { api, errorMessage } from "@/lib/client/api";
import type { UsageSummary } from "@/lib/client/types";
import { formatNumber, formatUsd, providerLabel } from "@/lib/client/format";
import { useToast } from "../ui/toast";
import { Spinner } from "../ui/primitives";
import { Card, PageHeader } from "./shell";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** One entry per UTC day in the range, so quiet days show as empty slots. */
function fillDays(daily: UsageSummary["daily"], rangeDays: number): UsageSummary["daily"] {
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const out: UsageSummary["daily"] = [];
  const today = new Date();
  for (let i = rangeDays - 1; i >= 0; i--) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i)).toISOString().slice(0, 10);
    out.push(byDay.get(day) ?? { day, requests: 0, estimatedCostUsd: 0 });
  }
  return out;
}

export function UsageSettings() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<{ usage: UsageSummary; pricingAsOf: string } | null>(null);

  useEffect(() => {
    api<{ usage: UsageSummary; pricingAsOf: string }>(`/api/usage?days=${days}`).then(setData).catch((e) => toast(errorMessage(e), "error"));
  }, [days, toast]);

  const u = data?.usage.rangeDays === days ? data.usage : undefined;
  const maxDaily = Math.max(1, ...(u?.daily.map((d) => d.requests) ?? [1]));
  const series = u ? fillDays(u.daily, u.rangeDays) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title="Usage" description="Requests, tokens and estimated costs for your own API keys." />
        <div className="mb-6 flex rounded-xl border border-border bg-surface p-1 text-sm" role="tablist" aria-label="Range">
          {[7, 30, 90].map((d) => (
            <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)} className={clsx("rounded-lg px-3 py-1", days === d ? "bg-brand text-white" : "text-muted hover:text-text")}>
              {d}d
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          Costs are <strong>estimates</strong> from published list prices (as of {data?.pricingAsOf ?? "…"}) and the token counts providers report. They are not your bill: check each provider&apos;s billing dashboard for actual charges.
        </p>
      </div>
      {!u ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Requests" value={formatNumber(u.totals.requests)} sub={`${u.totals.failures} failed`} />
            <Stat label="Tokens in / out" value={`${formatNumber(u.totals.inputTokens)} / ${formatNumber(u.totals.outputTokens)}`} />
            <Stat label="Estimated cost" value={formatUsd(u.totals.estimatedCostUsd)} sub="estimate only" />
            <Stat label="Conversations" value={formatNumber(u.totals.conversations)} sub={`${formatNumber(u.totals.messages)} messages`} />
          </div>
          <Card>
            <h2 className="font-semibold">Daily requests</h2>
            {u.daily.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No activity in this period.</p>
            ) : (
              <div className="mt-4 flex h-36 items-end gap-1" aria-label="Daily requests chart">
                {series.map((d) => (
                  <div key={d.day} className="group relative flex-1">
                    <div className="rounded-t-md bg-brand/80 transition group-hover:bg-brand" style={{ height: d.requests ? `${(d.requests / maxDaily) * 128 + 4}px` : "2px" }} />
                    <div className="pointer-events-none absolute bottom-full left-1/2 mb-1 hidden -translate-x-1/2 rounded-md bg-text px-2 py-1 text-[11px] whitespace-nowrap text-surface group-hover:block">
                      {d.day}: {d.requests} · {formatUsd(d.estimatedCostUsd)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <h2 className="font-semibold">By provider</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-2 font-medium">Provider</th>
                    <th className="py-2 font-medium">Requests</th>
                    <th className="py-2 font-medium">Failures</th>
                    <th className="py-2 font-medium">Tokens in / out</th>
                    <th className="py-2 font-medium">Avg latency</th>
                    <th className="py-2 text-right font-medium">Est. cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {u.byProvider.map((p) => (
                    <tr key={p.provider}>
                      <td className="py-2.5 font-medium">{providerLabel(p.provider)}</td>
                      <td>{formatNumber(p.requests)}</td>
                      <td className={p.failures ? "text-danger" : ""}>{p.failures}</td>
                      <td>{formatNumber(p.inputTokens)} / {formatNumber(p.outputTokens)}</td>
                      <td>{p.avgLatencyMs != null ? `${(p.avgLatencyMs / 1000).toFixed(1)}s` : "—"}</td>
                      <td className="text-right">{formatUsd(p.estimatedCostUsd)}</td>
                    </tr>
                  ))}
                  {!u.byProvider.length && (
                    <tr><td colSpan={6} className="py-4 text-center text-muted">No requests yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          <Card>
            <h2 className="font-semibold">By model</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr><th className="py-2 font-medium">Model</th><th className="py-2 font-medium">Requests</th><th className="py-2 font-medium">Tokens in / out</th><th className="py-2 text-right font-medium">Est. cost</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {u.byModel.map((m) => (
                    <tr key={`${m.provider}-${m.model}`}>
                      <td className="py-2.5"><span className="text-muted">{providerLabel(m.provider)} ·</span> {m.model}</td>
                      <td>{formatNumber(m.requests)}</td>
                      <td>{formatNumber(m.inputTokens)} / {formatNumber(m.outputTokens)}</td>
                      <td className="text-right">{m.unpriced ? <span className="text-muted" title="No published price on file for this model">n/a</span> : formatUsd(m.estimatedCostUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {u.recentErrors.length > 0 && (
            <Card>
              <h2 className="font-semibold">Recent provider errors</h2>
              <ul className="mt-3 divide-y divide-border text-sm">
                {u.recentErrors.map((e, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span>{providerLabel(e.provider)} · {e.model}</span>
                    <span className="font-mono text-danger">{e.errorCode}</span>
                    <span className="text-muted">{new Date(e.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
