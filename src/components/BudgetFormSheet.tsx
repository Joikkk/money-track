'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Trash2 } from 'lucide-react';
import { deleteBudget, saveBudget } from '@/lib/db';
import type { CategoryBudgetMetrics } from '@/lib/forecast';
import { ConfirmDialog, SheetDialog } from './SheetDialog';
import { useWorkspace } from './WorkspaceProvider';

interface BudgetFormSheetProps {
  open: boolean;
  onClose: () => void;
  editingBudget: CategoryBudgetMetrics | null;
  allBudgets: CategoryBudgetMetrics[];
  onOpenNewCategory: (onCreated: (catId: string) => void) => void;
}

export function BudgetFormSheet({
  open,
  onClose,
  editingBudget,
  allBudgets,
  onOpenNewCategory,
}: BudgetFormSheetProps) {
  const { data, periodMonth, refresh, showToast } = useWorkspace();
  const [name, setName] = useState('');
  const [selectedCatIds, setSelectedCatIds] = useState<string[]>([]);
  const [limitStr, setLimitStr] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const eligibleCategories = useMemo(() => {
    return (data?.categories ?? []).filter(
      (c) => !c.archived_at && c.name.toLowerCase() !== 'pemasukan'
    );
  }, [data?.categories]);

  // Map categoryId -> names of OTHER budgets in this month that include it
  const overlapMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const b of allBudgets) {
      if (editingBudget && b.budgetId === editingBudget.budgetId) continue;
      for (const cid of b.categoryIds) {
        const list = map.get(cid) ?? [];
        list.push(b.name);
        map.set(cid, list);
      }
    }
    return map;
  }, [allBudgets, editingBudget]);

  const selectedOverlaps = useMemo(() => {
    const catMap = new Map(eligibleCategories.map((c) => [c.id, c.name]));
    return selectedCatIds
      .map((cid) => {
        const owners = overlapMap.get(cid);
        if (!owners || owners.length === 0) return null;
        return { categoryName: catMap.get(cid) ?? 'Kategori', owners };
      })
      .filter((x): x is { categoryName: string; owners: string[] } => x !== null);
  }, [selectedCatIds, overlapMap, eligibleCategories]);

  const autoName = useMemo(() => {
    const catMap = new Map(eligibleCategories.map((c) => [c.id, c.name]));
    const names = selectedCatIds
      .map((id) => catMap.get(id))
      .filter((n): n is string => Boolean(n));
    if (names.length === 0) return '';
    if (names.length <= 2) return names.join(' & ');
    return `${names[0]} & ${names.length - 1} lainnya`;
  }, [selectedCatIds, eligibleCategories]);

  useEffect(() => {
    if (!open) return;
    if (editingBudget) {
      setName(editingBudget.name);
      setSelectedCatIds(editingBudget.categoryIds);
      setLimitStr(String(editingBudget.limit));
    } else {
      setName('');
      const firstFree = eligibleCategories.find((c) => !overlapMap.has(c.id));
      setSelectedCatIds(firstFree ? [firstFree.id] : []);
      setLimitStr('');
    }
    setFormError(null);
    setConfirmDeleteOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingBudget]);

  function toggleCategory(catId: string) {
    setSelectedCatIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const limit = Number(limitStr.replace(/[^\d]/g, ''));
    if (selectedCatIds.length === 0) {
      setFormError('Pilih minimal satu kategori.');
      return;
    }
    if (!limit || limit <= 0) {
      setFormError('Nominal batas harus lebih dari Rp0.');
      return;
    }

    const finalName = name.trim() || autoName || 'Budget';

    setSaving(true);
    setFormError(null);
    try {
      await saveBudget({
        userId: data?.userId,
        existingId: editingBudget?.budgetId,
        name: finalName,
        categoryIds: selectedCatIds,
        periodMonth,
        amountLimit: limit,
      });
      onClose();
      await refresh();
      showToast({
        text: editingBudget
          ? `Budget "${finalName}" diperbarui.`
          : `Budget "${finalName}" ditambahkan.`,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan budget.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editingBudget) return;
    setSaving(true);
    try {
      await deleteBudget(editingBudget.budgetId);
      setConfirmDeleteOpen(false);
      onClose();
      await refresh();
      showToast({ text: `Budget "${editingBudget.name}" dihapus.` });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menghapus budget.');
      setConfirmDeleteOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SheetDialog
        open={open}
        onClose={onClose}
        title={editingBudget ? 'Ubah Budget' : 'Tambah Budget'}
        subtitle={
          editingBudget
            ? 'Sisa dan estimasi langsung dihitung ulang.'
            : 'Satu budget bisa mencakup beberapa kategori sekaligus.'
        }
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Custom Budget Name */}
          <div>
            <label
              htmlFor="budget-name"
              className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
            >
              Nama budget
            </label>
            <input
              id="budget-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={autoName || 'Mis. Lifestyle & Belanja, Kos & Utilitas'}
              className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-0 focus-visible:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              Kosongkan untuk mengikuti nama kategori terpilih.
            </p>
          </div>

          {/* Multi-Category Selector */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--ink-secondary)]">
                Kategori ({selectedCatIds.length} dipilih)
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedCatIds(eligibleCategories.map((c) => c.id))}
                  className="font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] focus-visible:outline-none"
                >
                  Pilih semua
                </button>
                <span className="text-[var(--border-strong)]" aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedCatIds([])}
                  className="font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] focus-visible:outline-none"
                >
                  Bersihkan
                </button>
                <span className="text-[var(--border-strong)]" aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={() =>
                    onOpenNewCategory((createdId) =>
                      setSelectedCatIds((prev) =>
                        prev.includes(createdId) ? prev : [...prev, createdId]
                      )
                    )
                  }
                  className="font-semibold text-[var(--ink-primary)] underline underline-offset-2 focus-visible:outline-none"
                >
                  + Kategori baru
                </button>
              </div>
            </div>

            {eligibleCategories.length === 0 ? (
              <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-muted)]">
                Belum ada kategori pengeluaran. Tambah kategori baru terlebih dahulu.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                {eligibleCategories.map((cat) => {
                  const selected = selectedCatIds.includes(cat.id);
                  const hasOverlap = overlapMap.has(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleCategory(cat.id)}
                      className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span>{cat.name}</span>
                      {cat.is_fixed && (
                        <span className="text-[10px] opacity-75">Rutin</span>
                      )}
                      {hasOverlap && !selected && (
                        <span className="text-[10px] text-[var(--status-warning)]">•</span>
                      )}
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedOverlaps.length > 0 && (
              <div
                role="status"
                className="mt-2.5 flex items-start gap-2 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="font-semibold">Kategori sudah dipakai budget lain:</p>
                  <p>
                    {selectedOverlaps
                      .map((o) => `${o.categoryName} (${o.owners.join(', ')})`)
                      .join('; ')}
                    . Total aktual bulan ini tidak dihitung ganda.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Monthly Limit */}
          <div>
            <label
              htmlFor="budget-limit"
              className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
            >
              Batas bulanan (Rp)
            </label>
            <input
              id="budget-limit"
              type="text"
              inputMode="numeric"
              placeholder="1500000"
              value={limitStr}
              onChange={(e) => setLimitStr(e.target.value.replace(/[^\d]/g, ''))}
              className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-0 focus-visible:outline-none"
              required
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-[var(--status-danger)]" role="alert">
              {formError}
            </p>
          )}

          <div
            className={`flex items-center gap-3 pt-2 ${
              editingBudget ? 'justify-between' : 'justify-end'
            }`}
          >
            {editingBudget && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 text-sm font-medium text-[var(--status-danger)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Hapus
              </button>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-12 rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-12 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-55"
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
        onConfirm={handleDelete}
        title={`Hapus budget "${editingBudget?.name ?? ''}"?`}
        description="Hanya batas budget yang dihapus. Kategori dan riwayat transaksi tetap utuh."
        confirmLabel="Hapus budget"
        loading={saving}
      />
    </>
  );
}
