'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BudgetStatusBadge, getStatusBarColor } from '@/components/BudgetStatusBadge';
import { CategoryFormSheet } from '@/components/CategoryFormSheet';
import { ForecastChart } from '@/components/ForecastChart';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { ConfirmDialog, SheetDialog } from '@/components/SheetDialog';
import { useWorkspace } from '@/components/WorkspaceProvider';
import { isPastMonth } from '@/lib/date';
import { deleteBudget, upsertBudget } from '@/lib/db';
import {
  buildForecastChartSeries,
  computeBudgetSummary,
  type CategoryBudgetMetrics,
} from '@/lib/forecast';
import { formatRupiah } from '@/lib/format';

export default function BudgetPage() {
  const { data, loading, periodMonth, todayWib, refresh, showToast } = useWorkspace();
  const [selectedScope, setSelectedScope] = useState<string>('total');
  const [addOpen, setAddOpen] = useState(false);
  const [newCatId, setNewCatId] = useState('');
  const [newLimitStr, setNewLimitStr] = useState('');
  const [catSheetOpen, setCatSheetOpen] = useState(false);

  const [editingBudget, setEditingBudget] = useState<CategoryBudgetMetrics | null>(null);
  const [editLimitStr, setEditLimitStr] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  // Keep selectedScope valid if a category budget was deleted
  const activeScope = useMemo(() => {
    if (selectedScope === 'total') return 'total';
    const exists = summary?.categories.some((c) => c.categoryId === selectedScope);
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

  // Categories eligible for a new budget (active, not Pemasukan, no budget yet this month)
  const availableCategories = useMemo(() => {
    if (!data) return [];
    const budgetedIds = new Set(
      data.budgets.filter((b) => b.period_month === periodMonth).map((b) => b.category_id)
    );
    return data.categories.filter(
      (c) =>
        !c.archived_at &&
        c.name.toLowerCase() !== 'pemasukan' &&
        !budgetedIds.has(c.id)
    );
  }, [data, periodMonth]);

  function openAddSheet() {
    setNewCatId(availableCategories[0]?.id ?? '');
    setNewLimitStr('');
    setFormError(null);
    setAddOpen(true);
  }

  function openEditSheet(item: CategoryBudgetMetrics) {
    if (readOnly) return;
    setEditingBudget(item);
    setEditLimitStr(String(item.limit));
    setFormError(null);
    setConfirmDeleteOpen(false);
  }

  async function handleAddBudget(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    const limit = Number(newLimitStr.replace(/[^\d]/g, ''));
    if (!newCatId) {
      setFormError('Pilih kategori terlebih dahulu.');
      return;
    }
    if (!limit || limit <= 0) {
      setFormError('Nominal batas budget harus lebih dari Rp0.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await upsertBudget(data.userId, newCatId, periodMonth, limit);
      setAddOpen(false);
      await refresh();
      showToast({ text: 'Budget kategori ditambahkan.' });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menambah budget.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateBudget(e: FormEvent) {
    e.preventDefault();
    if (!data || !editingBudget) return;
    const limit = Number(editLimitStr.replace(/[^\d]/g, ''));
    if (!limit || limit <= 0) {
      setFormError('Nominal batas budget harus lebih dari Rp0.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await upsertBudget(data.userId, editingBudget.categoryId, periodMonth, limit);
      setEditingBudget(null);
      await refresh();
      showToast({ text: `Budget ${editingBudget.categoryName} diperbarui.` });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memperbarui budget.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBudget() {
    if (!editingBudget) return;
    setSaving(true);
    try {
      await deleteBudget(editingBudget.budgetId);
      setConfirmDeleteOpen(false);
      setEditingBudget(null);
      await refresh();
      showToast({ text: `Budget ${editingBudget.categoryName} dihapus.` });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menghapus budget.');
      setConfirmDeleteOpen(false);
    } finally {
      setSaving(false);
    }
  }

  const selectedCatMeta = summary?.categories.find((c) => c.categoryId === activeScope);

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              Budget &amp; Forecast
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              Total dihitung otomatis dari budget per kategori
            </p>
          </div>
          <div className="flex items-center gap-2">
            <MonthSwitcher />
            {!readOnly && (
              <button
                type="button"
                onClick={openAddSheet}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Budget</span>
              </button>
            )}
          </div>
        </header>

        {readOnly && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Budget bulan lampau bersifat hanya-lihat. Perubahan budget berlaku mulai bulan berjalan.
            </span>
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
              Belum ada budget kategori untuk bulan ini. Tambahkan batas pada kategori yang ingin kamu pantau.
            </p>
            {!readOnly && (
              <button
                type="button"
                onClick={openAddSheet}
                className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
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
                    Total Budget (otomatis dari {summary.categories.length} kategori)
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
                  <p className="text-[var(--ink-muted)]">Forecast akhir bulan</p>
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
                    <p className="text-[var(--ink-muted)]">Batas aman harian</p>
                    <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--ink-primary)]">
                      {formatRupiah(summary.total.safeDailySpend)}/hari
                    </p>
                  </div>
                )}
              </div>

              {summary.total.unbudgetedActual > 0 && (
                <p className="mt-3 text-xs text-[var(--ink-muted)] tabular-nums">
                  Pengeluaran kategori di luar budget:{' '}
                  <strong className="font-semibold text-[var(--ink-secondary)]">
                    {formatRupiah(summary.total.unbudgetedActual)}
                  </strong>
                </p>
              )}
            </section>

            {/* Per-category Budget List (Primary Focus) */}
            <section
              aria-label="Daftar budget per kategori"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Daftar Budget per Kategori
                </h2>
                {!readOnly && (
                  <span className="text-xs text-[var(--ink-muted)]">
                    Ketuk baris untuk ubah/hapus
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
                    className="w-full py-3.5 text-left transition-colors first:pt-1 last:pb-1 hover:bg-[var(--bg-canvas)] disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.categoryColor }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          {item.categoryName}
                        </span>
                        {item.isFixed && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                            Tagihan rutin
                          </span>
                        )}
                      </div>
                      <BudgetStatusBadge
                        status={item.status}
                        overageAmount={item.overageAmount}
                      />
                    </div>

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className={`h-full rounded-full ${getStatusBarColor(item.status)}`}
                        style={{ width: `${item.percentActual}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)] tabular-nums">
                      <span>
                        Aktual{' '}
                        <strong className="font-semibold text-[var(--ink-primary)]">
                          {formatRupiah(item.actual)}
                        </strong>{' '}
                        / {formatRupiah(item.limit)}
                      </span>
                      <span>
                        Forecast:{' '}
                        <strong className="font-semibold text-[var(--ink-primary)]">
                          {formatRupiah(item.forecastEom)}
                        </strong>
                        {item.safeDailySpend !== null && (
                          <> · Aman {formatRupiah(item.safeDailySpend)}/hr</>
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
                aria-label="Grafik aktual vs budget dan forecast"
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                      Aktual vs Budget &amp; Forecast
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Garis solid = aktual kumulatif, putus-putus = proyeksi akhir bulan
                    </p>
                  </div>

                  <select
                    aria-label="Pilih cakupan grafik"
                    value={activeScope}
                    onChange={(e) => setSelectedScope(e.target.value)}
                    className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
                  >
                    <option value="total">Total semua budget</option>
                    {summary.categories.map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.categoryName}
                      </option>
                    ))}
                  </select>
                </div>

                <ForecastChart
                  points={chartSeries.points}
                  limit={chartSeries.limit}
                  accentColor={selectedCatMeta?.categoryColor ?? '#0F172A'}
                />
              </section>
            )}
          </>
        ) : null}
      </div>

      {/* Add Budget Sheet */}
      <SheetDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Tambah Budget Kategori"
        subtitle="Berlaku mulai bulan berjalan dan otomatis disalin ke bulan berikutnya."
      >
        <form onSubmit={handleAddBudget} className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="add-budget-cat" className="text-xs font-medium text-[var(--ink-secondary)]">
                Kategori pengeluaran
              </label>
              <button
                type="button"
                onClick={() => setCatSheetOpen(true)}
                className="text-xs font-semibold text-[var(--focus-ring)] hover:underline"
              >
                + Kategori baru
              </button>
            </div>

            {availableCategories.length === 0 ? (
              <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-muted)]">
                Semua kategori pengeluaran sudah memiliki budget bulan ini. Buat kategori baru untuk menambah budget lain.
              </p>
            ) : (
              <select
                id="add-budget-cat"
                value={newCatId}
                onChange={(e) => setNewCatId(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
              >
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label htmlFor="add-budget-limit" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Batas bulanan (Rp)
            </label>
            <input
              id="add-budget-limit"
              type="text"
              inputMode="numeric"
              placeholder="1500000"
              value={newLimitStr}
              onChange={(e) => setNewLimitStr(e.target.value.replace(/[^\d]/g, ''))}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
              required
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-[var(--status-danger)]" role="alert">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="h-11 rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || availableCategories.length === 0}
              className="h-11 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-55"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </SheetDialog>

      {/* Edit / Delete Budget Sheet */}
      <SheetDialog
        open={Boolean(editingBudget)}
        onClose={() => setEditingBudget(null)}
        title={editingBudget ? `Ubah Budget ${editingBudget.categoryName}` : 'Ubah Budget'}
        subtitle="Sisa budget, forecast, dan status langsung dihitung ulang."
      >
        <form onSubmit={handleUpdateBudget} className="space-y-4">
          <div>
            <label htmlFor="edit-budget-limit" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Batas bulanan (Rp)
            </label>
            <input
              id="edit-budget-limit"
              type="text"
              inputMode="numeric"
              value={editLimitStr}
              onChange={(e) => setEditLimitStr(e.target.value.replace(/[^\d]/g, ''))}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
              required
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-[var(--status-danger)]" role="alert">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-[var(--status-danger-bg)] px-3.5 text-sm font-medium text-[var(--status-danger)] hover:bg-red-100"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Hapus
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingBudget(null)}
                className="h-11 rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-11 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-55"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </form>
      </SheetDialog>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteBudget}
        title={`Hapus budget ${editingBudget?.categoryName ?? ''}?`}
        description="Hanya batas budget bulan ini (dan bulan berikutnya) yang dihapus. Kategori dan seluruh riwayat transaksi tetap utuh."
        confirmLabel="Hapus budget"
        loading={saving}
      />

      <CategoryFormSheet
        open={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        onSaved={(saved) => setNewCatId(saved.id)}
      />
    </AppShell>
  );
}
