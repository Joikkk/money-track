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
import { usePathname } from 'next/navigation';
import { getMonthPeriod, getTodayWib } from '@/lib/date';
import { fetchWorkspaceData, type WorkspacePayload } from '@/lib/db';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import type { Transaction } from '@/lib/types';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'default' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface WorkspaceContextValue {
  periodMonth: string;
  setPeriodMonth: (next: string) => void;
  todayWib: string;
  data: WorkspacePayload | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  toast: ToastMessage | null;
  showToast: (msg: Omit<ToastMessage, 'id'>) => void;
  dismissToast: () => void;
  editingTx: Transaction | null;
  setEditingTx: (tx: Transaction | null) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const todayWib = useMemo(() => getTodayWib(), []);
  const [periodMonth, setPeriodMonth] = useState<string>(() => getMonthPeriod(todayWib));
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const isAuthPage = pathname === '/login';

  const refresh = useCallback(async () => {
    if (isAuthPage) return;
    if (!isSupabaseConfigured()) {
      setLoading(false);
      setError('Konfigurasi Supabase belum disetel.');
      return;
    }

    setLoading((prev) => (data ? prev : true));
    setError(null);
    try {
      const payload = await fetchWorkspaceData(periodMonth);
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data keuangan.');
    } finally {
      setLoading(false);
    }
  }, [isAuthPage, periodMonth, data]);

  useEffect(() => {
    if (isAuthPage) return;
    let active = true;
    setLoading(true);
    setError(null);

    if (!isSupabaseConfigured()) {
      setLoading(false);
      setError('Konfigurasi Supabase belum disetel.');
      return;
    }

    fetchWorkspaceData(periodMonth)
      .then((payload) => {
        if (active) {
          setData(payload);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat data.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [periodMonth, isAuthPage]);

  const dismissToast = useCallback(() => setToast(null), []);

  const showToast = useCallback((msg: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToast({ ...msg, id });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      periodMonth,
      setPeriodMonth,
      todayWib,
      data,
      loading,
      error,
      refresh,
      toast,
      showToast,
      dismissToast,
      editingTx,
      setEditingTx,
    }),
    [periodMonth, todayWib, data, loading, error, refresh, toast, showToast, dismissToast, editingTx]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
