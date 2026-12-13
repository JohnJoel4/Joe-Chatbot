"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import type { AuthUser, Preferences, ProviderStatus, ProviderMeta } from "@/lib/client/types";
import { ToastProvider } from "./ui/toast";

export type ProviderWithMeta = ProviderStatus & { meta: ProviderMeta };
type Theme = "system" | "light" | "dark";

interface AppState {
  ready: boolean;
  user: AuthUser | null;
  preferences: Preferences | null;
  providers: ProviderWithMeta[];
  theme: Theme;
  setTheme: (t: Theme) => void;
  refreshSession: () => Promise<AuthUser | null>;
  refreshProviders: () => Promise<void>;
  setPreferences: (p: Preferences) => void;
  setUser: (u: AuthUser | null) => void;
  ensureSession: () => Promise<AuthUser>;
}

const Ctx = createContext<AppState | null>(null);

function applyTheme(t: Theme) {
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [providers, setProviders] = useState<ProviderWithMeta[]>([]);
  const [theme, setThemeState] = useState<Theme>("system");

  const refreshProviders = useCallback(async () => {
    const res = await api<{ providers: ProviderWithMeta[] }>("/api/providers");
    setProviders(res.providers);
  }, []);

  const refreshSession = useCallback(async () => {
    const res = await api<{ user: AuthUser | null; preferences: Preferences | null }>("/api/auth/me");
    setUser(res.user);
    setPreferences(res.preferences);
    if (res.preferences) {
      setThemeState(res.preferences.theme);
      localStorage.setItem("jc-theme", res.preferences.theme);
      applyTheme(res.preferences.theme);
    }
    if (res.user) await refreshProviders();
    else setProviders([]);
    return res.user;
  }, [refreshProviders]);

  const ensureSession = useCallback(async () => {
    if (user) return user;
    const res = await api<{ user: AuthUser }>("/api/auth/guest", { method: "POST" });
    await refreshSession();
    return res.user;
  }, [user, refreshSession]);

  const setTheme = useCallback(
    (t: Theme) => {
      setThemeState(t);
      localStorage.setItem("jc-theme", t);
      applyTheme(t);
      if (user) {
        api<{ preferences: Preferences }>("/api/preferences", { method: "PATCH", json: { theme: t } })
          .then((r) => setPreferences(r.preferences))
          .catch(() => {});
      }
    },
    [user],
  );

  useEffect(() => {
    const saved = (localStorage.getItem("jc-theme") as Theme | null) ?? "system";
    // Reading browser storage once on mount; the server render cannot know it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setThemeState(saved);
    refreshSession()
      .catch(() => {})
      .finally(() => setReady(true));
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme((localStorage.getItem("jc-theme") as Theme | null) ?? "system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [refreshSession]);

  const value = useMemo<AppState>(
    () => ({ ready, user, preferences, providers, theme, setTheme, refreshSession, refreshProviders, setPreferences, setUser, ensureSession }),
    [ready, user, preferences, providers, theme, setTheme, refreshSession, refreshProviders, ensureSession],
  );

  return (
    <Ctx.Provider value={value}>
      <ToastProvider>{children}</ToastProvider>
    </Ctx.Provider>
  );
}

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside <Providers>");
  return ctx;
}
