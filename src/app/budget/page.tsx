'use client';

import { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Lock, Plus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BudgetFormSheet } from '@/components/BudgetFormSheet';
import { BudgetStatusBadge, getStatusBarColor } from '@/components/BudgetStatusBadge';
import { CategoryFormSheet } from '@/components/CategoryFormSheet';
import { MonthSwitcher } from '@/components/MonthSwitcher';

const ForecastChart = dynamic(
  () => import('@/components/ForecastChart').then((m) => m.ForecastChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 w-full animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
    ),
  }
);
import { useWorkspace } from '@/components/WorkspaceProvider';
import { isPastMonth } from '@/lib/date';
import {
  buildForecastChartSeries,
  computeBudgetSummary,
  type CategoryBudgetMetrics,
} from '@/lib/forecast';
import { formatRupiah } from '@/lib/format';

export default function BudgetPage() {
  const { data, loading, error, periodMonth, todayWib, refresh } = useWorkspace();
  const [selectedScope, setSelectedScope] = useState<string>('total');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<CategoryBudgetMetrics | null>(null);
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const onCategoryCreatedRef = useRef<((catId: string) => void) | null>(null);

  const readOnly = isPastMonth(periodMonth, todayWib);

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

  // Scope uses budgetId (or 'total')
  const activeScope = useMemo(() => {
    if (selectedScope === 'total') return 'total';
    const exists = summary?.categories.some((b) => b.budgetId === selectedScope);
    return exists ? selectedScope : 'total';
  }, [selectedScope, summary]);

  const chartSeries = useMemo(() => {
    if (!data || !summary?.total.hasBudgets) return null;
    return buildForecastChartSeries(
      data.transactions,
      data.budgets,
      data.categories,
      periodMonth,
      activeScope,
      todayWib
    );
  }, [data, summary, periodMonth, activeScope, todayWib]);

  function openAddSheet() {
    setEditingBudget(null);
    setSheetOpen(true);
  }

  function openEditSheet(item: CategoryBudgetMetrics) {
    if (readOnly) return;
    setEditingBudget(item);
    setSheetOpen(true);
  }

  const selectedBudgetMeta = summary?.categories.find((b) => b.budgetId === activeScope);

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              Budget &amp; Estimasi
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              Total dihitung otomatis dari semua budget aktif
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MonthSwitcher />
            {!readOnly && (
              <button
                type="button"
                onClick={openAddSheet}
                className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah</span>
              </button>
            )}
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]"
          >
            <span className="min-w-0 flex-1">{error}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="h-10 shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-primary)]"
            >
              Muat ulang
            </button>
          </div>
        )}

        {readOnly && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Budget bulan lampau hanya dapat dilihat.</span>
          </div>
        )}

        {loading && !data ? (
          <div className="h-64 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
        ) : summary && !summary.total.hasBudgets ? (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center">
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              Total pengeluaran bulan ini
            </p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-[var(--ink-primary)]">
              {formatRupiah(summary.total.totalExpense)}
            </p>
            <p className="mx-auto mt-3 max-w-sm text-sm text-[var(--ink-secondary)]">
              Belum ada budget. Buat budget kustom untuk memantau estimasi akhir bulan.
            </p>
            {!readOnly && (
              <button
                type="button"
                onClick={openAddSheet}
                className="mt-5 inline-flex h-12 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Buat budget pertama</span>
              </button>
            )}
          </section>
        ) : summary ? (
          <>
            {/* Automatic Total Budget Header */}
            <section
              aria-label="Total budget otomatis"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[var(--ink-muted)]">
                    Total Budget ({summary.categories.length} budget aktif)
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
                    {formatRupiah(summary.total.budgetedActual)}{' '}
                    <span className="text-base font-medium text-[var(--ink-muted)]">
                      / {formatRupiah(summary.total.totalLimit)}
                    </span>
                  </p>
                </div>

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
              </div>

              <div className="mt-3.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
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

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-3.5 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-[var(--ink-muted)]">Estimasi Akhir Bulan</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--ink-primary)]">
                    {formatRupiah(summary.total.forecastEom)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">Sisa budget</p>
                  <p
                    className={`mt-0.5 text-sm font-bold tabular-nums ${
                      summary.total.remaining < 0
                        ? 'text-[var(--status-danger)]'
                        : 'text-[var(--ink-primary)]'
                    }`}
                  >
                    {formatRupiah(summary.total.remaining)}
                  </p>
                </div>
                {summary.total.safeDailySpend !== null && (
                  <div>
                    <p className="text-[var(--ink-muted)]">Batas harian</p>
                    <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--ink-primary)]">
                      {formatRupiah(summary.total.safeDailySpend)}/hr
                    </p>
                  </div>
                )}
              </div>

              {summary.total.unbudgetedActual > 0 && (
                <p className="mt-3 text-xs text-[var(--ink-muted)] tabular-nums">
                  Di luar budget:{' '}
                  <strong className="font-semibold text-[var(--ink-secondary)]">
                    {formatRupiah(summary.total.unbudgetedActual)}
                  </strong>
                </p>
              )}
            </section>

            {/* Custom Budget List */}
            <section
              aria-label="Daftar budget"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Daftar Budget
                </h2>
                {!readOnly && (
                  <span className="text-xs text-[var(--ink-muted)]">
                    Ketuk untuk ubah
                  </span>
                )}
              </div>

              <div className="divide-y divide-[var(--border-subtle)]">
                {summary.categories.map((item) => (
                  <button
                    key={item.budgetId}
                    type="button"
                    disabled={readOnly}
                    onClick={() => openEditSheet(item)}
                    className="w-full py-3.5 text-left transition-colors first:pt-1 last:pb-1 hover:bg-[var(--bg-canvas)] focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.categoryColor }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          {item.name}
                        </span>
                        {item.isFixed && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                            Rutin
                          </span>
                        )}
                      </div>
                      <BudgetStatusBadge
                        status={item.status}
                        overageAmount={item.overageAmount}
                      />
                    </div>

                    {item.categoryNames.length > 0 &&
                      !(
                        item.categoryNames.length === 1 &&
                        item.categoryNames[0] === item.name
                      ) && (
                        <p className="mt-1 truncate pl-[18px] text-[11px] text-[var(--ink-muted)]">
                          {item.categoryNames.join(', ')}
                        </p>
                      )}

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className={`h-full rounded-full ${getStatusBarColor(item.status)}`}
                        style={{ width: `${item.percentActual}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)] tabular-nums">
                      <span>
                        <strong className="font-semibold text-[var(--ink-primary)]">
                          {formatRupiah(item.actual)}
                        </strong>{' '}
                        / {formatRupiah(item.limit)}
                      </span>
                      <span>
                        Estimasi:{' '}
                        <strong className="font-semibold text-[var(--ink-primary)]">
                          {formatRupiah(item.forecastEom)}
                        </strong>
                        {item.safeDailySpend !== null && (
                          <> · {formatRupiah(item.safeDailySpend)}/hr</>
                        )}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Interactive Actual vs Budget + Forecast Chart */}
            {chartSeries && (
              <section
                aria-label="Grafik aktual vs budget dan estimasi akhir bulan"
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                      Aktual vs Budget
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Proyeksi kumulatif sampai akhir bulan
                    </p>
                  </div>

                  <select
                    aria-label="Pilih cakupan grafik"
                    value={activeScope}
                    onChange={(e) => setSelectedScope(e.target.value)}
                    className="h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] focus:outline-none focus-visible:outline-none"
                  >
                    <option value="total">Total semua budget</option>
                    {summary.categories.map((b) => (
                      <option key={b.budgetId} value={b.budgetId}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <ForecastChart
                  points={chartSeries.points}
                  limit={chartSeries.limit}
                  accentColor={selectedBudgetMeta?.categoryColor}
                />
              </section>
            )}
          </>
        ) : null}
      </div>

      <BudgetFormSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        editingBudget={editingBudget}
        allBudgets={summary?.categories ?? []}
        onOpenNewCategory={(cb) => {
          onCategoryCreatedRef.current = cb;
          setCatSheetOpen(true);
        }}
      />

      <CategoryFormSheet
        open={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        onSaved={(saved) => {
          onCategoryCreatedRef.current?.(saved.id);
          onCategoryCreatedRef.current = null;
        }}
      />
    </AppShell>
  );
}
