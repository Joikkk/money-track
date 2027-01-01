'use client';

import { useState, type KeyboardEvent } from 'react';
import { AlertCircle, Plus, SendHorizontal, Sparkles } from 'lucide-react';
import { insertTransactions, upsertCategoryKeyword } from '@/lib/db';
import { formatShortDateId } from '@/lib/date';
import { formatRupiah } from '@/lib/format';
import { parseChatInput } from '@/lib/parser';
import {
  TRANSACTION_TYPE_LABELS,
  type ParsedItem,
} from '@/lib/types';
import { useWorkspace } from './WorkspaceProvider';

interface PreviewDraft extends ParsedItem {
  amountInput: string;
  saveKeyword: boolean;
  keywordText: string;
}

interface ChatInputBarProps {
  onOpenManual: () => void;
}

function suggestKeyword(description: string): string {
  const words = description
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['beli', 'bayar', 'buat', 'untuk', 'yang'].includes(w));
  return words[0] ?? description.trim().toLowerCase().split(/\s+/)[0] ?? '';
}

export function ChatInputBar({ onOpenManual }: ChatInputBarProps) {
  const { data, todayWib, refresh, showToast, setEditingTx } = useWorkspace();
  const [input, setInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [drafts, setDrafts] = useState<PreviewDraft[] | null>(null);

  const activeCategories = (data?.categories ?? []).filter((c) => !c.archived_at);

  async function handleParseAndSubmit() {
    const trimmed = input.trim();
    if (!trimmed || !data || submitting) return;

    const result = parseChatInput(trimmed, data.categories, data.keywords, todayWib);
    if (result.items.length === 0) return;

    if (result.canAutoSave) {
      setSubmitting(true);
      try {
        const inserted = await insertTransactions(
          data.userId,
          result.items.map((item) => ({
            type: item.type,
            amount: item.amount!,
            description: item.description,
            raw_input: item.rawInput,
            category_id: item.categoryId,
            payment_method: item.paymentMethod,
            tx_date: item.txDate,
            split_group_id: item.splitGroupId,
          }))
        );
        setInput('');
        await refresh();
        const first = inserted[0];
        const summaryText =
          inserted.length === 1
            ? `Tersimpan: ${first.description} ${formatRupiah(first.amount)}`
            : `Tersimpan ${inserted.length} transaksi sekaligus`;
        showToast({
          text: summaryText,
          actionLabel: first ? 'Edit' : undefined,
          onAction: first ? () => setEditingTx(first) : undefined,
        });
      } catch (err) {
        showToast({
          text: err instanceof Error ? err.message : 'Gagal menyimpan transaksi.',
          tone: 'error',
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Show Preview Card for confirmation
    setDrafts(
      result.items.map((item) => ({
        ...item,
        amountInput: item.amount ? String(item.amount) : '',
        saveKeyword: false,
        keywordText: suggestKeyword(item.description),
      }))
    );
  }

  function updateDraft(tempId: string, patch: Partial<PreviewDraft>) {
    setDrafts((prev) =>
      prev
        ? prev.map((d) => {
            if (d.tempId !== tempId) return d;
            const next = { ...d, ...patch };
            const parsedAmount = Number(next.amountInput.replace(/[^\d]/g, ''));
            next.amount = parsedAmount > 0 ? parsedAmount : null;
            next.validationError = next.amount ? null : 'Nominal wajib diisi';
            return next;
          })
        : null
    );
  }

  const canConfirmDrafts =
    drafts !== null &&
    drafts.length > 0 &&
    drafts.every((d) => d.amount !== null && d.amount > 0 && !d.validationError);

  async function handleConfirmDrafts() {
    if (!drafts || !data || !canConfirmDrafts || submitting) return;
    setSubmitting(true);
    try {
      const inserted = await insertTransactions(
        data.userId,
        drafts.map((d) => ({
          type: d.type,
          amount: d.amount!,
          description: d.description,
          raw_input: d.rawInput,
          category_id: d.type === 'pindah_dana' ? null : d.categoryId,
          payment_method: d.type === 'pindah_dana' ? null : d.paymentMethod,
          tx_date: d.txDate,
          split_group_id: d.splitGroupId,
        }))
      );

      // Persist new keywords if checked
      for (const d of drafts) {
        if (d.saveKeyword && d.categoryId && d.keywordText.trim()) {
          await upsertCategoryKeyword(data.userId, d.categoryId, d.keywordText.trim(), 0);
        }
      }

      setDrafts(null);
      setInput('');
      await refresh();
      showToast({
        text:
          inserted.length === 1
            ? `Tersimpan: ${inserted[0].description} ${formatRupiah(inserted[0].amount)}`
            : `Tersimpan ${inserted.length} transaksi.`,
      });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal menyimpan transaksi.',
        tone: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleParseAndSubmit();
    }
  }

  return (
    <div className="sticky bottom-16 z-20 md:bottom-4">
      {drafts && (
        <div
          className="mb-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-lg"
          role="region"
          aria-label="Konfirmasi transaksi"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--status-warning)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Konfirmasi Transaksi
              </h2>
            </div>
            <span className="text-xs text-[var(--ink-muted)]">
              Periksa nominal atau kategori
            </span>
          </div>

          <div className="space-y-3">
            {drafts.map((item) => (
              <div
                key={item.tempId}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--ink-primary)]">
                      {item.description}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                      {TRANSACTION_TYPE_LABELS[item.type]} · {formatShortDateId(item.txDate)}
                      {item.paymentMethod ? ` · ${item.paymentMethod}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-[var(--ink-muted)]">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Nominal untuk ${item.description}`}
                      placeholder="Nominal"
                      value={item.amountInput}
                      onChange={(e) =>
                        updateDraft(item.tempId, {
                          amountInput: e.target.value.replace(/[^\d]/g, ''),
                        })
                      }
                      className={`h-9 w-28 rounded-lg border bg-[var(--bg-surface)] px-2.5 text-right text-sm font-semibold tabular-nums ${
                        item.validationError
                          ? 'border-[var(--status-danger)] text-[var(--status-danger)]'
                          : 'border-[var(--border-strong)] text-[var(--ink-primary)]'
                      }`}
                    />
                  </div>
                </div>

                {item.validationError && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[var(--status-danger)]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {item.validationError}
                  </p>
                )}

                {item.type !== 'pindah_dana' && (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`cat-${item.tempId}`}
                        className="shrink-0 text-xs font-medium text-[var(--ink-secondary)]"
                      >
                        Kategori
                      </label>
                      <select
                        id={`cat-${item.tempId}`}
                        value={item.categoryId ?? ''}
                        onChange={(e) =>
                          updateDraft(item.tempId, { categoryId: e.target.value })
                        }
                        className="h-9 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)]"
                      >
                        {activeCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {item.isCategoryUnknown && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                          <input
                            type="checkbox"
                            checked={item.saveKeyword}
                            onChange={(e) =>
                              updateDraft(item.tempId, { saveKeyword: e.target.checked })
                            }
                            className="h-4 w-4 accent-[var(--accent-primary)]"
                          />
                          <span>Simpan kata kunci baru</span>
                        </label>
                        {item.saveKeyword && (
                          <input
                            type="text"
                            aria-label="Kata kunci baru"
                            value={item.keywordText}
                            onChange={(e) =>
                              updateDraft(item.tempId, { keywordText: e.target.value })
                            }
                            placeholder="kata kunci"
                            className="h-8 w-36 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--ink-primary)]"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-3.5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrafts(null)}
              className="h-9 rounded-xl border border-[var(--border-strong)] px-3.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!canConfirmDrafts || submitting}
              onClick={handleConfirmDrafts}
              className="h-9 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-end gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-sm">
        <button
          type="button"
          onClick={onOpenManual}
          aria-label="Input transaksi manual"
          title="Input manual terstruktur"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </button>

        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Catat transaksi cepat"
          placeholder='Ketik cepat: "kopi 25k qris", "+gaji 5jt", "makan 100k talangin 50k"'
          className="max-h-28 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
        />

        <button
          type="button"
          disabled={!input.trim() || submitting}
          onClick={handleParseAndSubmit}
          aria-label="Kirim transaksi"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <SendHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
