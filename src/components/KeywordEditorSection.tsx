'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  deleteCategoryKeyword,
  updateCategoryKeyword,
  upsertCategoryKeyword,
} from '@/lib/db';
import { formatRupiah } from '@/lib/format';
import { parseChatInput } from '@/lib/parser';
import { TRANSACTION_TYPE_LABELS, type CategoryKeyword } from '@/lib/types';
import { useWorkspace } from './WorkspaceProvider';

export function KeywordEditorSection() {
  const { data, todayWib, refresh, showToast } = useWorkspace();
  const activeCategories = useMemo(
    () =>
      (data?.categories ?? []).filter(
        (c) =>
          !c.archived_at &&
          !['tanpa kategori', 'lainnya'].includes(c.name.trim().toLowerCase())
      ),
    [data?.categories]
  );

  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [newKeyword, setNewKeyword] = useState('');
  const [newPriority, setNewPriority] = useState('0');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKeyword, setEditKeyword] = useState('');
  const [editPriority, setEditPriority] = useState('0');

  const [simInput, setSimInput] = useState('');

  const effectiveCatId = selectedCatId || activeCategories[0]?.id || '';

  const catKeywords = useMemo(() => {
    return (data?.keywords ?? [])
      .filter((k) => k.category_id === effectiveCatId)
      .sort((a, b) => b.priority - a.priority || b.keyword.length - a.keyword.length);
  }, [data?.keywords, effectiveCatId]);

  const simResult = useMemo(() => {
    if (!data || !simInput.trim()) return null;
    return parseChatInput(simInput, data.categories, data.keywords, todayWib);
  }, [data, simInput, todayWib]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!data || !effectiveCatId || !newKeyword.trim()) return;
    setSaving(true);
    try {
      await upsertCategoryKeyword(
        data.userId,
        effectiveCatId,
        newKeyword.trim(),
        Number(newPriority) || 0
      );
      setNewKeyword('');
      setNewPriority('0');
      await refresh();
      showToast({ text: 'Kata kunci disimpan.' });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal menyimpan kata kunci.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  }

  function startEdit(kw: CategoryKeyword) {
    setEditingId(kw.id);
    setEditKeyword(kw.keyword);
    setEditPriority(String(kw.priority));
  }

  async function handleSaveEdit(id: string) {
    if (!editKeyword.trim()) return;
    setSaving(true);
    try {
      await updateCategoryKeyword(id, {
        keyword: editKeyword.trim(),
        priority: Number(editPriority) || 0,
      });
      setEditingId(null);
      await refresh();
      showToast({ text: 'Kata kunci diperbarui.' });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal mengubah kata kunci.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setSaving(true);
    try {
      await deleteCategoryKeyword(id);
      await refresh();
      showToast({ text: 'Kata kunci dihapus.' });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal menghapus kata kunci.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Editor kata kunci dan simulasi chat"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-5"
    >
      <div>
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          Kata Kunci Chat &amp; Simulasi
        </h2>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          Atur kata kunci auto-kategori dan prioritasnya, lalu uji kalimat langsung.
        </p>
      </div>

      {/* Live Parser Simulator */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
        <label
          htmlFor="sim-input"
          className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]"
        >
          <Search className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
          <span>Tes Simulasi Kalimat</span>
        </label>
        <input
          id="sim-input"
          type="text"
          value={simInput}
          onChange={(e) => setSimInput(e.target.value)}
          placeholder='Contoh: "baju olahraga 250k qris" atau "makan 100k talangin 50k"'
          className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
        />

        {simResult && simResult.items.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-muted)]">
                Hasil ({simResult.items.length} item)
              </span>
              <span
                className={
                  simResult.canAutoSave
                    ? 'rounded-md bg-[var(--status-safe-bg)] px-2 py-0.5 font-semibold text-[var(--status-safe)]'
                    : 'rounded-md bg-[var(--status-warning-bg)] px-2 py-0.5 font-semibold text-[var(--status-warning)]'
                }
              >
                {simResult.canAutoSave ? 'Auto-simpan' : 'Perlu konfirmasi'}
              </span>
            </div>

            {simResult.items.map((item) => (
              <div
                key={item.tempId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    {item.description}
                  </p>
                  <p className="text-[var(--ink-muted)]">
                    {TRANSACTION_TYPE_LABELS[item.type]}
                    {item.categoryName ? ` · ${item.categoryName}` : ''}
                    {item.matchedKeyword ? ` (cocok: "${item.matchedKeyword}")` : ''}
                    {item.paymentMethod ? ` · ${item.paymentMethod}` : ''}
                  </p>
                </div>
                <span className="font-bold tabular-nums text-[var(--ink-primary)]">
                  {item.amount ? formatRupiah(item.amount) : 'Nominal kosong'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Category Filter + Add Keyword Form */}
      <div className="space-y-3">
        <div>
          <label
            htmlFor="kw-cat-select"
            className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
          >
            Pilih kategori
          </label>
          <select
            id="kw-cat-select"
            value={effectiveCatId}
            onChange={(e) => {
              setSelectedCatId(e.target.value);
              setEditingId(null);
            }}
            className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--ink-primary)]"
          >
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="kw-new-word"
              className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
            >
              Kata kunci baru
            </label>
            <input
              id="kw-new-word"
              type="text"
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              placeholder="mis. kopi susu"
              className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
            />
          </div>
          <div className="w-20">
            <label
              htmlFor="kw-new-prio"
              className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
            >
              Prioritas
            </label>
            <input
              id="kw-new-prio"
              type="number"
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-center text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={saving || !newKeyword.trim()}
            aria-label="Tambah kata kunci"
            className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah</span>
          </button>
        </form>
      </div>

      {/* Keyword List */}
      <div className="divide-y divide-[var(--border-subtle)]">
        {catKeywords.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--ink-muted)]">
            Belum ada kata kunci di kategori ini.
          </p>
        ) : (
          catKeywords.map((kw) => {
            const isEditing = editingId === kw.id;
            return (
              <div
                key={kw.id}
                className="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-1"
              >
                {isEditing ? (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label="Ubah kata kunci"
                      value={editKeyword}
                      onChange={(e) => setEditKeyword(e.target.value)}
                      className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-sm text-[var(--ink-primary)]"
                    />
                    <input
                      type="number"
                      aria-label="Ubah prioritas"
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value)}
                      className="h-10 w-16 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-center text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      aria-label="Simpan perubahan kata kunci"
                      onClick={() => handleSaveEdit(kw.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-on-primary)]"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Batal ubah kata kunci"
                      onClick={() => setEditingId(null)}
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-medium text-[var(--ink-primary)]">
                        {kw.keyword}
                      </span>
                      {kw.priority !== 0 && (
                        <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--ink-muted)]">
                          P{kw.priority}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Ubah kata kunci ${kw.keyword}`}
                        onClick={() => startEdit(kw)}
                        className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        aria-label={`Hapus kata kunci ${kw.keyword}`}
                        onClick={() => handleDelete(kw.id)}
                        className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
