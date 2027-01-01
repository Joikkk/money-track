'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { saveCategory } from '@/lib/db';
import type { Category } from '@/lib/types';
import { SheetDialog } from './SheetDialog';
import { useWorkspace } from './WorkspaceProvider';

const COLOR_SWATCHES = [
  '#F97316',
  '#EC4899',
  '#10B981',
  '#A855F7',
  '#0EA5E9',
  '#6366F1',
  '#14B8A6',
  '#EAB308',
  '#EF4444',
  '#64748B',
];

interface CategoryFormSheetProps {
  open: boolean;
  onClose: () => void;
  editingCategory?: Category | null;
  onSaved?: (saved: Category) => void;
}

export function CategoryFormSheet({
  open,
  onClose,
  editingCategory,
  onSaved,
}: CategoryFormSheetProps) {
  const { data, refresh, showToast } = useWorkspace();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLOR_SWATCHES[0]);
  const [isFixed, setIsFixed] = useState(false);
  const [keywordsInput, setKeywordsInput] = useState('');
  const [keywordsTouched, setKeywordsTouched] = useState(false);
  const [allowTransfer, setAllowTransfer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSystemProtected = Boolean(
    editingCategory &&
      ['tanpa kategori', 'lainnya', 'pemasukan'].includes(editingCategory.name.trim().toLowerCase())
  );

  useEffect(() => {
    if (!open) return;
    if (editingCategory) {
      setName(editingCategory.name);
      setColor(editingCategory.color || COLOR_SWATCHES[0]);
      setIsFixed(editingCategory.is_fixed);
      setKeywordsInput('');
      setKeywordsTouched(true);
    } else {
      setName('');
      setColor(COLOR_SWATCHES[0]);
      setIsFixed(false);
      setKeywordsInput('');
      setKeywordsTouched(false);
    }
    setAllowTransfer(false);
    setError(null);
  }, [open, editingCategory]);

  // Default initial keywords to lowercase category name when adding
  const parsedKeywords = useMemo(() => {
    const raw = keywordsTouched ? keywordsInput : name.trim().toLowerCase();
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean)
      )
    );
  }, [keywordsInput, keywordsTouched, name]);

  // Detect keyword conflicts with other active categories
  const conflicts = useMemo(() => {
    if (!data || parsedKeywords.length === 0) return [];
    const catMap = new Map(data.categories.map((c) => [c.id, c]));
    return parsedKeywords
      .map((kw) => {
        const existing = data.keywords.find(
          (k) => k.keyword === kw && k.category_id !== editingCategory?.id
        );
        if (!existing) return null;
        const owner = catMap.get(existing.category_id);
        if (!owner || owner.archived_at) return null;
        return { keyword: kw, ownerName: owner.name };
      })
      .filter((x): x is { keyword: string; ownerName: string } => x !== null);
  }, [data, parsedKeywords, editingCategory]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const trimmed = name.trim();
    if (!trimmed) {
      setError('Nama kategori wajib diisi.');
      return;
    }

    const existingCategories = data?.categories ?? [];
    const dupActive = existingCategories.find(
      (c) =>
        !c.archived_at &&
        c.id !== editingCategory?.id &&
        c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (dupActive) {
      setError(`Kategori "${dupActive.name}" sudah ada.`);
      return;
    }

    if (conflicts.length > 0 && !allowTransfer) {
      setError('Centang persetujuan pemindahan kata kunci atau ubah kata kunci yang bentrok.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const saved = await saveCategory({
        userId: data?.userId,
        existingId: editingCategory?.id,
        name: isSystemProtected && editingCategory ? editingCategory.name : trimmed,
        color,
        isFixed,
        initialKeywords: editingCategory ? undefined : parsedKeywords,
        existingCategories,
      });
      await refresh();
      showToast({
        text: editingCategory
          ? `Kategori "${saved.name}" diperbarui.`
          : `Kategori "${saved.name}" siap digunakan.`,
      });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kategori.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SheetDialog
      open={open}
      onClose={onClose}
      title={editingCategory ? 'Ubah Kategori' : 'Kategori Baru'}
      subtitle={
        editingCategory
          ? 'Sesuaikan warna atau status tagihan rutin.'
          : 'Langsung tersedia untuk budget dan deteksi chat.'
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="cat-name" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
            Nama kategori
          </label>
          <input
            id="cat-name"
            type="text"
            disabled={isSystemProtected}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mis. Kopi & Nongkrong"
            className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:opacity-70"
            required
          />
          {isSystemProtected && (
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Nama kategori bawaan sistem tidak dapat diubah.
            </p>
          )}
        </div>

        <div>
          <span className="mb-2 block text-xs font-medium text-[var(--ink-secondary)]">
            Warna penanda
          </span>
          <div className="flex flex-wrap gap-2">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Pilih warna ${swatch}`}
                aria-pressed={color === swatch}
                onClick={() => setColor(swatch)}
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-transform ${
                  color === swatch
                    ? 'scale-105 border-[var(--ink-primary)] ring-2 ring-[var(--focus-ring)]'
                    : 'border-[var(--border-subtle)]'
                }`}
              >
                <span
                  className="h-5 w-5 rounded-full"
                  style={{ backgroundColor: swatch }}
                />
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
          <div>
            <p className="text-sm font-medium text-[var(--ink-primary)]">
              Tagihan rutin (dibayar sekali sebulan)
            </p>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Forecast akhir bulan tidak dikalikan harian (mis. kos, wifi, listrik).
            </p>
          </div>
          <input
            type="checkbox"
            checked={isFixed}
            onChange={(e) => setIsFixed(e.target.checked)}
            className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
          />
        </label>

        {!editingCategory && (
          <div>
            <label htmlFor="cat-keywords" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Kata kunci awal (pisahkan dengan koma)
            </label>
            <input
              id="cat-keywords"
              type="text"
              value={keywordsTouched ? keywordsInput : name.trim().toLowerCase()}
              onChange={(e) => {
                setKeywordsTouched(true);
                setKeywordsInput(e.target.value);
                setAllowTransfer(false);
              }}
              placeholder="kopi, latte, kafe"
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
            />
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Default otomatis mengikuti nama kategori.
            </p>

            {conflicts.length > 0 && (
              <div className="mt-2.5 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="space-y-1.5">
                    <p className="font-semibold">Kata kunci sudah dipakai kategori lain:</p>
                    <ul className="list-disc pl-4">
                      {conflicts.map((c) => (
                        <li key={c.keyword}>
                          <code className="font-mono">{c.keyword}</code> di{' '}
                          <strong>{c.ownerName}</strong>
                        </li>
                      ))}
                    </ul>
                    <label className="mt-2 flex cursor-pointer items-center gap-2 font-medium text-[var(--ink-primary)]">
                      <input
                        type="checkbox"
                        checked={allowTransfer}
                        onChange={(e) => setAllowTransfer(e.target.checked)}
                        className="h-4 w-4 accent-[var(--brand-emerald)]"
                      />
                      <span>Pindahkan kata kunci di atas ke kategori baru ini</span>
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="text-xs font-medium text-[var(--status-danger)]" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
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
      </form>
    </SheetDialog>
  );
}
