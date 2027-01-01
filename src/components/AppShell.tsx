'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Home,
  PieChart,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { EditTxSheet } from './EditTxSheet';
import { useWorkspace } from './WorkspaceProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/budget', label: 'Budget', icon: PieChart },
  { href: '/rekap', label: 'Rekap', icon: BarChart3 },
  { href: '/settings', label: 'Pengaturan', icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { toast, dismissToast, data } = useWorkspace();

  const openTalanginCount = data?.openTalangin.length ?? 0;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] md:flex">
      {/* Desktop compact sidebar */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-56 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-subtle)] md:bg-[var(--bg-surface)] md:px-3 md:py-5">
        <div className="mb-6 flex items-center gap-2.5 px-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white">
            <Wallet className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--ink-primary)]">Money Track</p>
            <p className="truncate text-[11px] text-[var(--ink-muted)]">Keuangan Pribadi</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'flex h-11 items-center justify-between rounded-xl bg-[var(--bg-subtle)] px-3 text-sm font-semibold text-[var(--ink-primary)]'
                    : 'flex h-11 items-center justify-between rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]'
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.href === '/rekap' && openTalanginCount > 0 && (
                  <span className="rounded-full bg-[var(--status-info-bg)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--status-info)]">
                    {openTalanginCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {data?.email && (
          <div className="mt-4 border-t border-[var(--border-subtle)] px-2.5 pt-3">
            <p className="truncate text-xs text-[var(--ink-muted)]">{data.email}</p>
          </div>
        )}
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-24 pt-5 md:px-8 md:pb-10 md:pt-7">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Navigasi bawah"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[var(--ink-primary)]'
                    : 'relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[var(--ink-muted)]'
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
                {item.href === '/rekap' && openTalanginCount > 0 && (
                  <span className="absolute right-4 top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-info)] px-1 text-[10px] font-bold tabular-nums text-white">
                    {openTalanginCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 top-4 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ${
            toast.tone === 'error'
              ? 'bg-[var(--status-danger)] text-white'
              : 'bg-[var(--ink-primary)] text-white'
          }`}
        >
          <span className="min-w-0 truncate font-medium">{toast.text}</span>
          <div className="flex shrink-0 items-center gap-2">
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  dismissToast();
                }}
                className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/25"
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Tutup notifikasi"
              className="rounded p-1 text-white/75 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <EditTxSheet />
    </div>
  );
}
