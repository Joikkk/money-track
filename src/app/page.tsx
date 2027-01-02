'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, HandCoins, TrendingUp } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BudgetStatusBadge, getStatusBarColor } from '@/components/BudgetStatusBadge';
import { ChatInputBar } from '@/components/ChatInputBar';
import { ManualTxSheet } from '@/components/ManualTxSheet';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { TransactionRow } from '@/components/TransactionRow';
import { useWorkspace } from '@/components/WorkspaceProvider';
import { computeBudgetSummary } from '@/lib/forecast';
import { formatRupiah } from '@/lib/format';

export default function HomePage() {
  const { data, loading, error, periodMonth, todayWib, setEditingTx, refresh } = useWorkspace();
  const [manualOpen, setManualOpen] = useState(false);

  const summary = useMemo(() => {
    if (!data) return null;
    return computeBudgetSummary(
      data.transactions,
      data.budgets,
      data.categories,
      periodMonth,
      todayWib
    );
  }, [data, periodMonth, todayWib]);

  const catMap = useMemo(
    () => new Map((data?.categories ?? []).map((c) => [c.id, c])),
    [data?.categories]
  );

  const walletMap = useMemo(
    () => new Map((data?.wallets ?? []).map((w) => [w.id, w])),
    [data?.wallets]
  );

  const recentTxs = (data?.transactions ?? []).slice(0, 12);
  const openTalanginTotal = (data?.openTalangin ?? []).reduce((acc, t) => acc + t.amount, 0);

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              Ringkasan
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              Pengeluaran &amp; estimasi bulan ini
            </p>
          </div>
          <MonthSwitcher />
        </header>

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => refresh()}
              className="h-10 shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-primary)]"
            >
              Muat ulang
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-5" aria-busy="true" aria-label="Memuat ringkasan">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="h-3 w-28 animate-pulse rounded bg-[var(--bg-subtle)]" />
              <div className="mt-2.5 h-8 w-44 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
              <div className="mt-4 flex gap-4 border-t border-[var(--border-subtle)] pt-3.5">
                <div className="h-3 w-24 animate-pulse rounded bg-[var(--bg-subtle)]" />
                <div className="h-3 w-24 animate-pulse rounded bg-[var(--bg-subtle)]" />
              </div>
              <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-4">
                <div className="h-2 w-full animate-pulse rounded-full bg-[var(--bg-subtle)]" />
                <div className="flex justify-between">
                  <div className="h-3 w-36 animate-pulse rounded bg-[var(--bg-subtle)]" />
                  <div className="h-3 w-24 animate-pulse rounded bg-[var(--bg-subtle)]" />
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3.5">
              <div className="h-4 w-32 animate-pulse rounded bg-[var(--bg-subtle)]" />
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--bg-subtle)]" />
                      <div className="h-2.5 w-20 animate-pulse rounded bg-[var(--bg-subtle)]" />
                    </div>
                  </div>
                  <div className="h-3.5 w-16 animate-pulse rounded bg-[var(--bg-subtle)]" />
                </div>
              ))}
            </div>
          </div>
        ) : summary ? (
          <>
            {/* Monthly spending & automatic budget summary */}
            <section
              aria-label="Ringkasan pengeluaran bulan ini"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[var(--ink-muted)]">
                    Total pengeluaran
                  </p>
                  <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-[var(--ink-primary)]">
                    {formatRupiah(summary.total.totalExpense)}
                  </p>
                </div>

                {summary.total.hasBudgets && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {summary.total.isEarlyEstimate && (
                      <span className="inline-flex items-center rounded-md bg-[var(--status-warning-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-warning)]">
                        Estimasi awal
                      </span>
                    )}
                    <BudgetStatusBadge
                      status={summary.total.status}
                      overageAmount={summary.total.overageAmount}
                    />
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--border-subtle)] pt-3.5 text-xs">
                <span className="text-[var(--ink-muted)]">
                  Masuk{' '}
                  <strong className="font-semibold tabular-nums text-[var(--status-safe)]">
                    +{formatRupiah(summary.total.totalIncome)}
                  </strong>
                </span>
                <span className="text-[var(--ink-muted)]">
                  Selisih{' '}
                  <strong className="font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatRupiah(summary.total.netCashflow)}
                  </strong>
                </span>
                {openTalanginTotal > 0 && (
                  <Link
                    href="/rekap?tab=talangin"
                    className="inline-flex items-center gap-1 font-medium text-[var(--status-info)] hover:underline"
                  >
                    <HandCoins className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="tabular-nums">
                      Talangin {formatRupiah(openTalanginTotal)}
                    </span>
                  </Link>
                )}
              </div>

              {summary.total.hasBudgets ? (
                <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-4">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--ink-secondary)]">
                      Total budget
                    </span>
                    <span className="font-semibold tabular-nums text-[var(--ink-primary)]">
                      {formatRupiah(summary.total.budgetedActual)} /{' '}
                      {formatRupiah(summary.total.totalLimit)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-full ${getStatusBarColor(summary.total.status)}`}
                      style={{
                        width: `${Math.min(
                          100,
                          summary.total.totalLimit > 0
                            ? Math.round(
                                (summary.total.budgetedActual / summary.total.totalLimit) * 100
                              )
                            : 0
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      Estimasi Akhir Bulan:{' '}
                      <strong className="font-semibold text-[var(--ink-primary)]">
                        {formatRupiah(summary.total.forecastEom)}
                      </strong>
                    </span>
                    {summary.total.safeDailySpend !== null && (
                      <span className="tabular-nums">
                        Batas harian:{' '}
                        <strong className="font-semibold text-[var(--ink-primary)]">
                          {formatRupiah(summary.total.safeDailySpend)}
                        </strong>
                      </span>
                    )}
                  </div>
                  {summary.total.unbudgetedActual > 0 && (
                    <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                      Di luar budget: {formatRupiah(summary.total.unbudgetedActual)}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  <p className="text-xs text-[var(--ink-muted)]">
                    Belum ada budget kategori bulan ini.
                  </p>
                  <Link
                    href="/budget"
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
                  >
                    <span>Buat budget pertama</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </section>

            {/* Per-category budget progress */}
            {summary.categories.length > 0 && (
              <section
                aria-label="Budget per kategori"
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
              >
                <div className="mb-3.5 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Budget Kategori
                  </h2>
                  <Link
                    href="/budget"
                    className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <span>Grafik &amp; Atur</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="space-y-3.5">
                  {summary.categories.map((item) => (
                    <div key={item.budgetId} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--ink-primary)]">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.categoryColor }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.name}</span>
                          {item.isFixed && (
                            <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                              Rutin
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 tabular-nums text-[var(--ink-secondary)]">
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {formatRupiah(item.actual)}
                          </strong>{' '}
                          / {formatRupiah(item.limit)}
                        </span>
                      </div>
                      {item.categoryNames.length > 0 &&
                        !(
                          item.categoryNames.length === 1 &&
                          item.categoryNames[0] === item.name
                        ) && (
                          <p className="truncate pl-[18px] text-[11px] text-[var(--ink-muted)]">
                            {item.categoryNames.join(', ')}
                          </p>
                        )}
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className={`h-full rounded-full ${getStatusBarColor(item.status)}`}
                          style={{ width: `${item.percentActual}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Recent transactions */}
            <section
              aria-label="Transaksi terbaru"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Transaksi Terbaru
                </h2>
                <Link
                  href="/rekap"
                  className="inline-flex min-h-9 items-center text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  Semua
                </Link>
              </div>

              {recentTxs.length === 0 ? (
                <div className="px-2 py-8 text-center">
                  <p className="text-sm font-medium text-[var(--ink-primary)]">
                    Belum ada transaksi
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Ketik &ldquo;Makan 50rb qris&rdquo; di kolom bawah untuk mulai mencatat.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {recentTxs.map((tx) => (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      category={tx.category_id ? catMap.get(tx.category_id) : undefined}
                      walletName={tx.wallet_id ? walletMap.get(tx.wallet_id)?.name : undefined}
                      destinationWalletName={
                        tx.destination_wallet_id
                          ? walletMap.get(tx.destination_wallet_id)?.name
                          : undefined
                      }
                      onSelect={setEditingTx}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}

        <ChatInputBar onOpenManual={() => setManualOpen(true)} />
      </div>

      <ManualTxSheet open={manualOpen} onClose={() => setManualOpen(false)} />
    </AppShell>
  );
}
