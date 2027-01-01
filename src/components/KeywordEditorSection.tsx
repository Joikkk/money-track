'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteCategoryKeyword,
  isFallbackCategoryName,
  isSystemProtectedCategory,
  resolveAuthenticatedUserId,
  updateCategoryKeyword,
  upsertCategoryKeyword,
} from '@/lib/db';
import { formatRupiah } from '@/lib/format';
import { parseChatInput } from '@/lib/parser';
import {
  TRANSACTION_TYPE_LABELS,
  type Category,
  type CategoryKeyword,
} from '@/lib/types';
import { useWorkspace } from './WorkspaceProvider';

interface KeywordEditorSectionProps {
  onCreateCategory: () => void;
  onEditCategory: (cat: Category) => void;
  onDeleteCategory: (cat: Category) => void;
}

export function KeywordEditorSection({
  onCreateCategory,
  onEditCategory,
  onDeleteCategory,
}: KeywordEditorSectionProps) {
  const { data, todayWib, refresh, showToast } = useWorkspace();

  const activeCategories = useMemo(
    () => (data?.categories ?? []).filter((c) => !c.archived_at),
    [data?.categories]
  );

  const keywordsByCat = useMemo(() => {
    const map = new Map<string, CategoryKeyword[]>();
    for (const kw of data?.keywords ?? []) {
      const list = map.get(kw.category_id) ?? [];
      list.push(kw);
      map.set(kw.category_id, list);
    }
    for (const [cid, list] of map.entries()) {
      list.sort((a, b) => b.priority - a.priority || b.keyword.length - a.keyword.length);
      map.set(cid, list);
    }
    return map;
  }, [data?.keywords]);

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [newKwByCat, setNewKwByCat] = useState<Record<string, string>>({});
  const [newPrioByCat, setNewPrioByCat] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKeyword, setEditKeyword] = useState('');
  const [editPriority, setEditPriority] = useState('0');

  const [simInput, setSimInput] = useState('');

  const simResult = useMemo(() => {
    if (!data || !simInput.trim()) return null;
    return parseChatInput(simInput, data.categories, data.keywords, todayWib);
  }, [data, simInput, todayWib]);

  const expandableCategories = useMemo(
    () => activeCategories.filter((c) => !isFallbackCategoryName(c.name)),
    [activeCategories]
  );

  const allExpanded =
    expandableCategories.length > 0 &&
    expandableCategories.every((c) => Boolean(expandedIds[c.id]));

  function toggleCategory(catId: string) {
    setExpandedIds((prev) => ({ ...prev, [catId]: !prev[catId] }));
  }

  function toggleAll() {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const c of expandableCategories) next[c.id] = true;
      setExpandedIds(next);
    }
  }

  async function handleAddKeyword(e: FormEvent, categoryId: string) {
    e.preventDefault();
    const word = (newKwByCat[categoryId] ?? '').trim();
    if (!word || saving) return;

    const prio = Number(newPrioByCat[categoryId] ?? '0') || 0;
    setSaving(true);
    try {
      const uid = await resolveAuthenticatedUserId(data?.userId);
      await upsertCategoryKeyword(uid, categoryId, word, prio);
      setNewKwByCat((prev) => ({ ...prev, [categoryId]: '' }));
      setNewPrioByCat((prev) => ({ ...prev, [categoryId]: '0' }));
      await refresh();
      showToast({ text: 'Kata kunci ditambahkan.' });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal menambah kata kunci.',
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
    if (!editKeyword.trim() || saving) return;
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

  async function handleDeleteKeyword(id: string) {
    if (saving) return;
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
      aria-label="Kategori dan kata kunci chat"
      className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      {/* Header + Add Category CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Kategori &amp; Kata Kunci Chat
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Uji kalimat, lalu ketuk kategori untuk kelola kata kunci &amp; prioritasnya.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateCategory}
          className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Kategori baru</span>
        </button>
      </div>

      {/* Live Parser Simulator (kept at top) */}
      <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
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
          placeholder='Contoh: "grab unlimited 50k" atau "makan 100k talangin 50k"'
          className="h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-0 focus-visible:outline-none"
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

      {/* Accordion Toolbar */}
      {activeCategories.length > 0 && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[var(--ink-muted)] tabular-nums">
            {activeCategories.length} kategori aktif
          </span>
          {expandableCategories.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="min-h-9 rounded-lg px-2.5 font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] focus-visible:outline-none"
            >
              {allExpanded ? 'Tutup semua' : 'Buka semua'}
            </button>
          )}
        </div>
      )}

      {/* Unified Category Accordion List */}
      <div className="space-y-2.5">
        {activeCategories.map((cat) => {
          const isFallback = isFallbackCategoryName(cat.name);
          const isSystem = isSystemProtectedCategory(cat);
          const keywords = keywordsByCat.get(cat.id) ?? [];
          const isOpen = Boolean(expandedIds[cat.id]);
          const kwInputVal = newKwByCat[cat.id] ?? '';
          const prioInputVal = newPrioByCat[cat.id] ?? '0';

          return (
            <div
              key={cat.id}
              className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
            >
              {/* Category Header Row */}
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleCategory(cat.id)}
                  className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: cat.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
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
                      {isFallback ? 'Fallback otomatis' : `${keywords.length} kata kunci`}
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--ink-muted)] transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {/* Direct Category Actions */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Ubah kategori ${cat.name}`}
                    onClick={() => onEditCategory(cat)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] focus-visible:outline-none"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {!isSystem && (
                    <button
                      type="button"
                      aria-label={`Hapus kategori ${cat.name}`}
                      onClick={() => onDeleteCategory(cat)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-bg)] focus-visible:outline-none"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {/* Expanded Keywords Panel */}
              {isOpen && (
                <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3.5">
                  {isFallback ? (
                    <p className="text-xs text-[var(--ink-muted)]">
                      Kategori ini dipakai otomatis saat kalimat chat belum cocok dengan kata kunci kategori lain.
                    </p>
                  ) : (
                    <>
                      {/* Add Keyword Inline Form */}
                      <form
                        onSubmit={(e) => void handleAddKeyword(e, cat.id)}
                        className="flex flex-wrap items-end gap-2"
                      >
                        <div className="min-w-[10rem] flex-1">
                          <label
                            htmlFor={`add-kw-${cat.id}`}
                            className="mb-1 block text-[11px] font-medium text-[var(--ink-muted)]"
                          >
                            Tambah kata kunci
                          </label>
                          <input
                            id={`add-kw-${cat.id}`}
                            type="text"
                            value={kwInputVal}
                            onChange={(e) =>
                              setNewKwByCat((prev) => ({
                                ...prev,
                                [cat.id]: e.target.value,
                              }))
                            }
                            placeholder="mis. kopi susu"
                            className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-0 focus-visible:outline-none"
                          />
                        </div>
                        <div className="w-20">
                          <label
                            htmlFor={`add-prio-${cat.id}`}
                            className="mb-1 block text-[11px] font-medium text-[var(--ink-muted)]"
                          >
                            Prioritas
                          </label>
                          <input
                            id={`add-prio-${cat.id}`}
                            type="number"
                            value={prioInputVal}
                            onChange={(e) =>
                              setNewPrioByCat((prev) => ({
                                ...prev,
                                [cat.id]: e.target.value,
                              }))
                            }
                            className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-center text-sm tabular-nums text-[var(--ink-primary)] focus:outline-none focus:ring-0 focus-visible:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={saving || !kwInputVal.trim()}
                          aria-label={`Tambah kata kunci ke ${cat.name}`}
                          className="inline-flex h-11 items-center justify-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 focus-visible:outline-none"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>Tambah</span>
                        </button>
                      </form>

                      {/* Keywords List */}
                      {keywords.length === 0 ? (
                        <p className="py-2 text-center text-xs text-[var(--ink-muted)]">
                          Belum ada kata kunci di kategori ini.
                        </p>
                      ) : (
                        <div className="divide-y divide-[var(--border-subtle)]">
                          {keywords.map((kw) => {
                            const isEditing = editingId === kw.id;
                            return (
                              <div
                                key={kw.id}
                                className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-0"
                              >
                                {isEditing ? (
                                  <div className="flex flex-1 flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      aria-label="Ubah kata kunci"
                                      value={editKeyword}
                                      onChange={(e) => setEditKeyword(e.target.value)}
                                      className="h-10 min-w-[8rem] flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-0 focus-visible:outline-none"
                                    />
                                    <input
                                      type="number"
                                      aria-label="Ubah prioritas"
                                      value={editPriority}
                                      onChange={(e) => setEditPriority(e.target.value)}
                                      className="h-10 w-16 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-center text-sm tabular-nums text-[var(--ink-primary)] focus:outline-none focus:ring-0 focus-visible:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={saving}
                                      aria-label="Simpan kata kunci"
                                      onClick={() => void handleSaveEdit(kw.id)}
                                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-on-primary)] focus-visible:outline-none"
                                    >
                                      <Check className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Batal ubah kata kunci"
                                      onClick={() => setEditingId(null)}
                                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-secondary)] focus-visible:outline-none"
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
                                        className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] focus-visible:outline-none"
                                      >
                                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={saving}
                                        aria-label={`Hapus kata kunci ${kw.keyword}`}
                                        onClick={() => void handleDeleteKeyword(kw.id)}
                                        className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] focus-visible:outline-none"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
