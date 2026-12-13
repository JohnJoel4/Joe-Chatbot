import "server-only";
import { sql } from "../db";
import { estimateCostUsd } from "@/lib/providers/catalog";

export interface UsageInput {
  userId: string;
  conversationId?: string | null;
  provider: string;
  model: string;
  kind: "chat" | "title" | "validate";
  success: boolean;
  errorCode?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  latencyMs?: number | null;
}

export async function recordUsage(u: UsageInput): Promise<void> {
  const cost = u.success ? estimateCostUsd(u.model, u.inputTokens, u.outputTokens) : null;
  await sql`
    insert into app.usage_records
      (user_id, conversation_id, provider, model, kind, success, error_code, input_tokens, output_tokens, estimated_cost_usd, latency_ms)
    values
      (${u.userId}, ${u.conversationId ?? null}, ${u.provider}, ${u.model}, ${u.kind}, ${u.success}, ${u.errorCode ?? null},
       ${u.inputTokens ?? null}, ${u.outputTokens ?? null}, ${cost}, ${u.latencyMs ?? null})
  `;
}

export interface UsageSummary {
  rangeDays: number;
  totals: { requests: number; failures: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number; messages: number; conversations: number };
  byProvider: { provider: string; requests: number; failures: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number; avgLatencyMs: number | null }[];
  byModel: { provider: string; model: string; requests: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number; unpriced: boolean }[];
  daily: { day: string; requests: number; estimatedCostUsd: number }[];
  recentErrors: { provider: string; model: string; errorCode: string; createdAt: string }[];
}

export async function usageSummary(userId: string, rangeDays = 30): Promise<UsageSummary> {
  const since = new Date(Date.now() - rangeDays * 86_400_000);
  const [totals] = await sql`
    select count(*)::int as requests,
           count(*) filter (where not success)::int as failures,
           coalesce(sum(input_tokens), 0)::int as input_tokens,
           coalesce(sum(output_tokens), 0)::int as output_tokens,
           coalesce(sum(estimated_cost_usd), 0)::float8 as cost
    from app.usage_records where user_id = ${userId} and created_at >= ${since} and kind <> 'validate'
  `;
  const [counts] = await sql`
    select (select count(*)::int from app.messages where user_id = ${userId}) as messages,
           (select count(*)::int from app.conversations where user_id = ${userId}) as conversations
  `;
  const byProvider = await sql`
    select provider, count(*)::int as requests, count(*) filter (where not success)::int as failures,
           coalesce(sum(input_tokens), 0)::int as input_tokens, coalesce(sum(output_tokens), 0)::int as output_tokens,
           coalesce(sum(estimated_cost_usd), 0)::float8 as cost, round(avg(latency_ms))::int as avg_latency
    from app.usage_records where user_id = ${userId} and created_at >= ${since} and kind <> 'validate'
    group by provider order by requests desc
  `;
  const byModel = await sql`
    select provider, model, count(*)::int as requests,
           coalesce(sum(input_tokens), 0)::int as input_tokens, coalesce(sum(output_tokens), 0)::int as output_tokens,
           coalesce(sum(estimated_cost_usd), 0)::float8 as cost,
           bool_or(success and estimated_cost_usd is null) as unpriced
    from app.usage_records where user_id = ${userId} and created_at >= ${since} and kind <> 'validate'
    group by provider, model order by requests desc limit 50
  `;
  const daily = await sql`
    select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as day, count(*)::int as requests,
           coalesce(sum(estimated_cost_usd), 0)::float8 as cost
    from app.usage_records where user_id = ${userId} and created_at >= ${since} and kind <> 'validate'
    group by 1 order by 1
  `;
  const recentErrors = await sql`
    select provider, model, error_code, created_at from app.usage_records
    where user_id = ${userId} and not success order by created_at desc limit 10
  `;
  return {
    rangeDays,
    totals: {
      requests: totals.requests,
      failures: totals.failures,
      inputTokens: totals.input_tokens,
      outputTokens: totals.output_tokens,
      estimatedCostUsd: totals.cost,
      messages: counts.messages,
      conversations: counts.conversations,
    },
    byProvider: byProvider.map((r) => ({
      provider: r.provider,
      requests: r.requests,
      failures: r.failures,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      estimatedCostUsd: r.cost,
      avgLatencyMs: r.avg_latency,
    })),
    byModel: byModel.map((r) => ({
      provider: r.provider,
      model: r.model,
      requests: r.requests,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      estimatedCostUsd: r.cost,
      unpriced: Boolean(r.unpriced),
    })),
    daily: daily.map((r) => ({ day: r.day, requests: r.requests, estimatedCostUsd: r.cost })),
    recentErrors: recentErrors.map((r) => ({ provider: r.provider, model: r.model, errorCode: r.error_code ?? "unknown", createdAt: new Date(r.created_at).toISOString() })),
  };
}
