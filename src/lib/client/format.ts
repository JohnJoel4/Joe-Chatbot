export function providerLabel(p: string | null | undefined): string {
  switch (p) {
    case "openai":
      return "OpenAI";
    case "anthropic":
      return "Anthropic";
    case "gemini":
      return "Gemini";
    case "mock":
      return "Mock";
    default:
      return p ?? "Unknown";
  }
}

export function formatUsd(n: number): string {
  if (n === 0) return "$0.00";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat().format(n);
}

export function groupByDate<T extends { lastMessageAt: string }>(items: T[]): { label: string; items: T[] }[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  const groups: Record<string, T[]> = { Today: [], Yesterday: [], "Previous 7 days": [], "Previous 30 days": [], Older: [] };
  for (const item of items) {
    const t = new Date(item.lastMessageAt).getTime();
    if (t >= startOfToday) groups.Today.push(item);
    else if (t >= startOfToday - day) groups.Yesterday.push(item);
    else if (t >= startOfToday - 7 * day) groups["Previous 7 days"].push(item);
    else if (t >= startOfToday - 30 * day) groups["Previous 30 days"].push(item);
    else groups.Older.push(item);
  }
  return Object.entries(groups)
    .filter(([, v]) => v.length)
    .map(([label, items]) => ({ label, items }));
}

export function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
