'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Home,
  Moon,
  PieChart,
  Settings,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { EditTxSheet } from './EditTxSheet';
import { useTheme } from './ThemeProvider';
import { useWorkspace } from './WorkspaceProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/budget', label: 'Budget', icon: PieChart },
  { href: '/dompet', label: 'Dompet', icon: Wallet },
  { href: '/rekap', label: 'Rekap', icon: BarChart3 },
  { href: '/settings', label: 'Pengaturan', icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { toast, dismissToast, data } = useWorkspace();
  const { resolvedMode, setMode } = useTheme();

  const openTalanginCount = data?.openTalangin.length ?? 0;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] md:flex">
      {/* Desktop compact sidebar */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-56 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-subtle)] md:bg-[var(--bg-surface)] md:px-3 md:py-5">
        <div className="mb-6 flex items-center gap-2.5 px-2.5">
          <Image
            src="/icon-192.png"
            alt="Money Track"
            width={36}
            height={36}
            className="h-9 w-9 rounded-xl border border-[var(--border-subtle)]"
          />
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
                    ? 'flex h-12 items-center justify-between rounded-xl bg-[var(--bg-subtle)] px-3 text-sm font-semibold text-[var(--ink-primary)]'
                    : 'flex h-12 items-center justify-between rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]'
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

        <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => setMode(resolvedMode === 'dark' ? 'light' : 'dark')}
            className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            {resolvedMode === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{resolvedMode === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
          </button>
          {data?.email && (
            <p className="truncate px-3 text-xs text-[var(--ink-muted)]">{data.email}</p>
          )}
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-5 md:px-8 md:pb-10 md:pt-7">
          {children}
        </main>
      </div>

      {/* Mobile thumb-zone bottom navigation bar */}
      <nav
        aria-label="Navigasi bawah"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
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
                    ? 'relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[var(--ink-primary)]'
                    : 'relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-[var(--ink-muted)]'
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
                {item.href === '/rekap' && openTalanginCount > 0 && (
                  <span className="absolute right-4 top-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-info)] px-1 text-[10px] font-bold tabular-nums text-white">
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
          className={`animate-toast-in fixed left-1/2 top-4 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ${
            toast.tone === 'error'
              ? 'bg-[var(--status-danger)] text-white'
              : 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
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
                className="rounded-lg border border-current/25 px-2.5 py-1 text-xs font-semibold"
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Tutup notifikasi"
              className="flex h-8 w-8 items-center justify-center rounded-lg opacity-75 hover:opacity-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <EditTxSheet />
    </div>
  );
}
