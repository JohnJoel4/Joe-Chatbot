"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import clsx from "clsx";
import { ArrowLeft, BarChart3, Brain, KeyRound, SlidersHorizontal, UserRound } from "lucide-react";
import { useApp } from "../providers";
import { Logo, Spinner } from "../ui/primitives";

const tabs = [
  { href: "/settings/providers", label: "Providers", icon: KeyRound },
  { href: "/settings/preferences", label: "Preferences", icon: SlidersHorizontal },
  { href: "/settings/memory", label: "Memory", icon: Brain },
  { href: "/settings/usage", label: "Usage", icon: BarChart3 },
  { href: "/settings/account", label: "Account", icon: UserRound },
];

export function SettingsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { ready, user, ensureSession } = useApp();
  useEffect(() => {
    if (ready && !user) ensureSession().catch(() => {});
  }, [ready, user, ensureSession]);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Link href="/chat" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-text" data-testid="back-to-chat">
            <ArrowLeft className="size-4" /> Back to chat
          </Link>
          <div className="ml-auto">
            <Logo />
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 md:flex-row md:py-10">
        <nav aria-label="Settings" className="flex shrink-0 gap-1 overflow-x-auto md:w-52 md:flex-col">
          {tabs.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              aria-current={pathname === t.href ? "page" : undefined}
              className={clsx(
                "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm whitespace-nowrap transition",
                pathname === t.href ? "bg-brand-soft font-medium text-brand" : "text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              <t.icon className="size-4" /> {t.label}
            </Link>
          ))}
        </nav>
        <section className="min-w-0 flex-1 animate-fade-in">{ready && user ? children : <div className="flex justify-center py-20"><Spinner /></div>}</section>
      </div>
    </div>
  );
}

export function PageHeader({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1.5 text-sm text-muted">{description}</p>}
    </div>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx("rounded-2xl border border-border bg-surface p-5 sm:p-6", className)}>{children}</div>;
}
