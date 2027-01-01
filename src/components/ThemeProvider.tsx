'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export type ThemeMode = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'money-track-theme';

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedMode: 'light' | 'dark';
  setMode: (next: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyDomMode(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === 'light' || mode === 'dark') {
    root.dataset.mode = mode;
  } else {
    delete root.dataset.mode;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);

    const saved = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      setModeState(saved);
      applyDomMode(saved);
    }

    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);

    // Sync from Supabase user metadata if present and no explicit local override
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data }) => {
        const pref = data.user?.user_metadata?.theme as ThemeMode | undefined;
        if (!saved && (pref === 'light' || pref === 'dark' || pref === 'system')) {
          setModeState(pref);
          localStorage.setItem(STORAGE_KEY, pref);
          applyDomMode(pref);
        }
      });
    }

    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    localStorage.setItem(STORAGE_KEY, next);
    applyDomMode(next);

    // Persist to Supabase user metadata in background if signed in
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      supabase.auth.updateUser({ data: { theme: next } }).catch(() => {});
    }
  }, []);

  const resolvedMode: 'light' | 'dark' =
    mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, resolvedMode, setMode }),
    [mode, resolvedMode, setMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
