'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Download,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Plus,
  Sun,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { CategoryFormSheet } from '@/components/CategoryFormSheet';
import { KeywordEditorSection } from '@/components/KeywordEditorSection';
import { ConfirmDialog } from '@/components/SheetDialog';
import { useTheme, type ThemeMode } from '@/components/ThemeProvider';
import { useWorkspace } from '@/components/WorkspaceProvider';
import { buildCsvFilename, generateTransactionsCsv } from '@/lib/csv';
import { getMonthPeriod } from '@/lib/date';
import { fetchTransactionsByRange, removeCategoryRpc } from '@/lib/db';
import { createClient } from '@/lib/supabase/client';
import type { Category } from '@/lib/types';

const THEME_OPTIONS: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
  { id: 'light', label: 'Terang', icon: Sun },
  { id: 'dark', label: 'Gelap', icon: Moon },
  { id: 'system', label: 'Sistem', icon: Monitor },
];

export default function SettingsPage() {
  const router = useRouter();
  const { data, loading, error, todayWib, refresh, showToast } = useWorkspace();
  const { mode, setMode } = useTheme();

  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [deletingCat, setDeletingCat] = useState<Category | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const [startDate, setStartDate] = useState(() => getMonthPeriod(todayWib));
  const [endDate, setEndDate] = useState(() => todayWib);
  const [exporting, setExporting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const activeCategories = useMemo(
    () => (data?.categories ?? []).filter((c) => !c.archived_at),
    [data?.categories]
  );

  const keywordCountByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const kw of data?.keywords ?? []) {
      map.set(kw.category_id, (map.get(kw.category_id) ?? 0) + 1);
    }
    return map;
  }, [data?.keywords]);

  async function handleDeleteCategory() {
    if (!deletingCat) return;
    setBusyDelete(true);
    try {
      await removeCategoryRpc(deletingCat.id);
      setDeletingCat(null);
      await refresh();
      showToast({ text: `Kategori "${deletingCat.name}" dihapus.` });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal menghapus kategori.',
        tone: 'error',
      });
      setDeletingCat(null);
    } finally {
      setBusyDelete(false);
    }
  }

  async function handleExportCsv(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    if (startDate > endDate) {
      showToast({
        text: 'Tanggal mulai harus sebelum tanggal akhir.',
        tone: 'error',
      });
      return;
    }

    setExporting(true);
    try {
      const txs = await fetchTransactionsByRange(startDate, endDate);
      const csv = generateTransactionsCsv(txs, data.categories, startDate, endDate);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildCsvFilename(startDate, endDate);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast({ text: `${txs.length} transaksi diekspor ke CSV.` });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal mengekspor CSV.',
        tone: 'error',
      });
    } finally {
      setExporting(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <header>
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
            Pengaturan
          </h1>
          <p className="text-xs text-[var(--ink-muted)]">
            Tampilan, kategori, kata kunci chat, dan ekspor data
          </p>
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

        {loading && !data && (
          <p className="text-xs text-[var(--ink-muted)]" role="status">
            Memuat kategori dan kata kunci...
          </p>
        )}

        {/* Theme Switcher */}
        <section
          aria-label="Mode tampilan"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">Tampilan</h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Pilih mode terang, gelap, atau ikuti perangkat.
          </p>
          <div
            role="radiogroup"
            aria-label="Pilih mode tampilan"
            className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
          >
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setMode(opt.id)}
                  className={
                    active
                      ? 'flex h-12 items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] text-xs font-semibold text-[var(--accent-on-primary)]'
                      : 'flex h-12 items-center justify-center gap-2 rounded-lg text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Keyword Editor & Live Simulator */}
        <KeywordEditorSection />

        {/* Manage Categories */}
        <section
          aria-label="Kelola kategori"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                Kategori
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Kategori yang pernah dipakai akan diarsipkan agar riwayat aman.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingCat(null);
                setCatSheetOpen(true);
              }}
              className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Kategori baru</span>
            </button>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {activeCategories.map((cat) => {
              const isSystem = ['tanpa kategori', 'lainnya', 'pemasukan'].includes(
                cat.name.trim().toLowerCase()
              );
              const kwCount = keywordCountByCat.get(cat.id) ?? 0;
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          {cat.name}
                        </span>
                        {cat.is_fixed && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                            Rutin
                          </span>
                        )}
                        {isSystem && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                            Sistem
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                        {kwCount} kata kunci
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Ubah kategori ${cat.name}`}
                      onClick={() => {
                        setEditingCat(cat);
                        setCatSheetOpen(true);
                      }}
                      className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {!isSystem && (
                      <button
                        type="button"
                        aria-label={`Hapus kategori ${cat.name}`}
                        onClick={() => setDeletingCat(cat)}
                        className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Export CSV */}
        <section
          aria-label="Ekspor CSV"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">Ekspor CSV</h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Siap dibuka di Excel &amp; Google Sheets, nominal angka polos.
          </p>

          <form onSubmit={handleExportCsv} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="csv-start" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  Dari tanggal
                </label>
                <input
                  id="csv-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm tabular-nums text-[var(--ink-primary)]"
                  required
                />
              </div>
              <div>
                <label htmlFor="csv-end" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  Sampai tanggal
                </label>
                <input
                  id="csv-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm tabular-nums text-[var(--ink-primary)]"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={exporting}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-55"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{exporting ? 'Menyiapkan...' : 'Unduh CSV'}</span>
            </button>
          </form>
        </section>

        {/* Account Info & Logout */}
        <section
          aria-label="Akun"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div>
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">Akun</h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              {data?.email || 'Akun pribadi aktif'}
            </p>
          </div>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="inline-flex h-12 items-center gap-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 text-xs font-semibold text-[var(--status-danger)] disabled:opacity-55"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{loggingOut ? 'Keluar...' : 'Keluar'}</span>
          </button>
        </section>
      </div>

      <CategoryFormSheet
        open={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        editingCategory={editingCat}
      />

      <ConfirmDialog
        open={Boolean(deletingCat)}
        onClose={() => setDeletingCat(null)}
        onConfirm={handleDeleteCategory}
        title={`Hapus "${deletingCat?.name ?? ''}"?`}
        description="Kategori yang belum pernah dipakai dihapus permanen. Yang sudah punya transaksi akan diarsipkan agar riwayat tetap aman."
        confirmLabel="Hapus kategori"
        loading={busyDelete}
      />
    </AppShell>
  );
}
