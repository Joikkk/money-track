'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  LayoutGrid,
  List,
  Plus,
  Smartphone,
  Wallet as WalletIcon,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { WalletFormSheet } from '@/components/WalletFormSheet';
import { useWorkspace } from '@/components/WorkspaceProvider';
import { formatRupiah } from '@/lib/format';
import { WALLET_TYPE_LABELS, type Wallet, type WalletType } from '@/lib/types';

type WalletViewMode = 'cards' | 'list';

const HIDE_BALANCE_KEY = 'mt:hide-balance';
const VIEW_MODE_KEY = 'mt:wallet-view-mode';

const LIST_GROUP_ORDER: readonly WalletType[] = ['e-wallet', 'bank', 'cash'] as const;

function WalletTypeIcon({ type, className = 'h-4 w-4' }: { type: WalletType; className?: string }) {
  if (type === 'bank') return <Landmark className={className} aria-hidden="true" />;
  if (type === 'e-wallet') return <Smartphone className={className} aria-hidden="true" />;
  return <Banknote className={className} aria-hidden="true" />;
}

export default function DompetPage() {
  const { data, loading } = useWorkspace();
  const [viewMode, setViewMode] = useState<WalletViewMode>('cards');
  const [hideBalance, setHideBalance] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(HIDE_BALANCE_KEY) === '1') setHideBalance(true);
      const savedView = localStorage.getItem(VIEW_MODE_KEY);
      if (savedView === 'cards' || savedView === 'list') setViewMode(savedView);
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleHideBalance() {
    setHideBalance((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HIDE_BALANCE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }

  function changeViewMode(next: WalletViewMode) {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_KEY, next);
    } catch {
      // ignore
    }
  }

  const activeWallets = useMemo(
    () => (data?.wallets ?? []).filter((w) => !w.archived_at),
    [data?.wallets]
  );

  const totalBalance = useMemo(
    () => activeWallets.reduce((sum, w) => sum + w.balance, 0),
    [activeWallets]
  );

  const groupedWallets = useMemo(() => {
    return LIST_GROUP_ORDER.map((groupType) => {
      const items = activeWallets.filter((w) => w.type === groupType);
      const subtotal = items.reduce((s, w) => s + w.balance, 0);
      return {
        type: groupType,
        label: WALLET_TYPE_LABELS[groupType],
        items,
        subtotal,
      };
    }).filter((g) => g.items.length > 0);
  }, [activeWallets]);

  const formatAmount = (amount: number) => (hideBalance ? '••••••••' : formatRupiah(amount));

  function openNewWallet() {
    setEditingWallet(null);
    setSheetOpen(true);
  }

  function openEditWallet(wallet: Wallet) {
    setEditingWallet(wallet);
    setSheetOpen(true);
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              Dompet Saya
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              Pantau saldo bank, e-wallet, dan uang tunai
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Mode tampilan dompet"
              className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
            >
              <button
                type="button"
                onClick={() => changeViewMode('cards')}
                aria-pressed={viewMode === 'cards'}
                className={
                  viewMode === 'cards'
                    ? 'inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-on-primary)]'
                    : 'inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kartu</span>
              </button>
              <button
                type="button"
                onClick={() => changeViewMode('list')}
                aria-pressed={viewMode === 'list'}
                className={
                  viewMode === 'list'
                    ? 'inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-on-primary)]'
                    : 'inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>List</span>
              </button>
            </div>

            <button
              type="button"
              onClick={openNewWallet}
              aria-label="Tambah dompet baru"
              className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-on-primary)] transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah</span>
            </button>
          </div>
        </header>

        {/* Total Balance Summary Card */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[var(--ink-muted)]">
                Total Saldo ({activeWallets.length} dompet aktif)
              </p>
              <p className="mt-1.5 text-3xl font-bold tracking-tight tabular-nums text-[var(--ink-primary)]">
                {formatAmount(totalBalance)}
              </p>
            </div>

            <button
              type="button"
              onClick={toggleHideBalance}
              aria-label={hideBalance ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              title={hideBalance ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            >
              {hideBalance ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {activeWallets.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3.5">
              {LIST_GROUP_ORDER.map((t) => {
                const sub = activeWallets
                  .filter((w) => w.type === t)
                  .reduce((s, w) => s + w.balance, 0);
                return (
                  <div key={t} className="min-w-0">
                    <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                      {WALLET_TYPE_LABELS[t]}
                    </p>
                    <p className="mt-0.5 truncate text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                      {formatAmount(sub)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {loading && !data ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="h-36 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
            <div className="h-36 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
          </div>
        ) : activeWallets.length === 0 ? (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
              <WalletIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-sm font-bold text-[var(--ink-primary)]">
              Belum ada dompet
            </h2>
            <p className="mx-auto mt-1 max-w-xs text-xs text-[var(--ink-muted)]">
              Tambahkan rekening bank, e-wallet, atau cash agar saldo otomatis terpotong setiap transaksi.
            </p>
            <button
              type="button"
              onClick={openNewWallet}
              className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Dompet Pertama
            </button>
          </section>
        ) : viewMode === 'cards' ? (
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Daftar kartu dompet">
            {activeWallets.map((wallet) => (
              <button
                key={wallet.id}
                type="button"
                onClick={() => openEditWallet(wallet)}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:border-[var(--border-strong)]"
              >
                <span
                  className="absolute inset-x-0 top-0 h-1.5"
                  style={{ backgroundColor: wallet.color }}
                  aria-hidden="true"
                />
                <div className="flex w-full items-start justify-between gap-3 pt-1">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                      <WalletTypeIcon type={wallet.type} className="h-3 w-3" />
                      {WALLET_TYPE_LABELS[wallet.type]}
                    </span>
                    <h2 className="mt-2 truncate text-base font-bold text-[var(--ink-primary)]">
                      {wallet.name}
                    </h2>
                  </div>

                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                    style={{ backgroundColor: wallet.color }}
                    aria-hidden="true"
                  >
                    <CreditCard className="h-4 w-4" />
                  </span>
                </div>

                <div className="mt-6 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-[var(--ink-muted)]">Saldo aktif</p>
                    <p
                      className={`mt-0.5 text-xl font-bold tabular-nums ${
                        wallet.balance < 0
                          ? 'text-[var(--status-danger)]'
                          : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {formatAmount(wallet.balance)}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)]">
                    Ubah
                  </span>
                </div>
              </button>
            ))}
          </section>
        ) : (
          <section className="space-y-4" aria-label="Daftar dompet per kategori">
            {groupedWallets.map((group) => (
              <div
                key={group.type}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <WalletTypeIcon type={group.type} className="h-4 w-4 text-[var(--ink-secondary)]" />
                    <h2 className="text-xs font-bold text-[var(--ink-secondary)]">
                      {group.label}
                    </h2>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                    {formatAmount(group.subtotal)}
                  </span>
                </div>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {group.items.map((wallet) => (
                    <button
                      key={wallet.id}
                      type="button"
                      onClick={() => openEditWallet(wallet)}
                      className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: wallet.color }}
                          aria-hidden="true"
                        >
                          <WalletTypeIcon type={wallet.type} className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                            {wallet.name}
                          </p>
                          <p className="text-xs text-[var(--ink-muted)]">
                            {WALLET_TYPE_LABELS[wallet.type]}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 text-sm font-bold tabular-nums ${
                          wallet.balance < 0
                            ? 'text-[var(--status-danger)]'
                            : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {formatAmount(wallet.balance)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>

      <WalletFormSheet
        open={sheetOpen}
        editingWallet={editingWallet}
        onClose={() => setSheetOpen(false)}
      />
    </AppShell>
  );
}
