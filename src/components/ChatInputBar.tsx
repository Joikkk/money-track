'use client';

import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertCircle, Plus, SendHorizontal, Sparkles, Wallet as WalletIcon } from 'lucide-react';
import {
  getFallbackCategory,
  insertTransactions,
  resolveAuthenticatedUserId,
  upsertCategoryKeyword,
} from '@/lib/db';
import { formatShortDateId } from '@/lib/date';
import { formatRupiah } from '@/lib/format';
import { parseChatInput } from '@/lib/parser';
import { TRANSACTION_TYPE_LABELS, type ParsedItem } from '@/lib/types';
import { useWorkspace } from './WorkspaceProvider';

interface PreviewDraft extends ParsedItem {
  amountInput: string;
  saveKeyword: boolean;
  keywordText: string;
}

interface ChatInputBarProps {
  onOpenManual: () => void;
}

interface QuickChip {
  label: string;
  value: string;
}

function buildQuickChips(wallets: Array<{ name: string; archived_at: string | null }>): QuickChip[] {
  const active = wallets.filter((w) => !w.archived_at);
  const kromName =
    active.find((w) => w.name.toLowerCase().includes('krom'))?.name ?? 'Krom';
  const gopayName =
    active.find((w) => w.name.toLowerCase().includes('gopay'))?.name ?? 'GoPay';

  return [
    { label: 'Bayar kos 1.4jt', value: `Bayar kos 1.4jt pakai ${kromName}` },
    { label: 'Google Pro 86rb', value: `Google Pro 86rb pakai ${gopayName}` },
    { label: 'Spotify 29,9rb', value: `Spotify 29,9rb pakai ${gopayName}` },
    { label: 'Token listrik 100rb', value: 'Token listrik 100rb' },
  ];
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
  const [defaultWalletId, setDefaultWalletId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [drafts, setDrafts] = useState<PreviewDraft[] | null>(null);

  const activeCategories = useMemo(
    () => (data?.categories ?? []).filter((c) => !c.archived_at),
    [data?.categories]
  );

  const activeWallets = useMemo(
    () => (data?.wallets ?? []).filter((w) => !w.archived_at),
    [data?.wallets]
  );

  const quickChips = useMemo(() => buildQuickChips(activeWallets), [activeWallets]);

  const walletById = useMemo(
    () => new Map(activeWallets.map((w) => [w.id, w])),
    [activeWallets]
  );

  const fallbackCategory = useMemo(
    () => getFallbackCategory(activeCategories),
    [activeCategories]
  );

  const walletRequired = activeWallets.length > 0;

  const isMissingWallet = (item: {
    type: string;
    walletId: string | null;
    destinationWalletId: string | null;
  }) => {
    if (!walletRequired) return false;
    if (!item.walletId) return true;
    if (
      item.type === 'pindah_dana' &&
      (!item.destinationWalletId || item.destinationWalletId === item.walletId)
    ) {
      return true;
    }
    return false;
  };

  const liveHint = useMemo(() => {
    if (!input.trim() || drafts) return null;
    const res = parseChatInput(
      input,
      data?.categories ?? [],
      data?.keywords ?? [],
      todayWib,
      activeWallets
    );
    if (res.items.length === 0) return null;
    if (res.items.length === 1) {
      const it = res.items[0];
      if (!it.amount) return 'Tambahkan nominal agar bisa disimpan';
      const resolvedWalletId = it.walletId ?? (defaultWalletId || null);
      const resolvedWalletName =
        it.walletName ?? (resolvedWalletId ? walletById.get(resolvedWalletId)?.name ?? null : null);
      const missingWallet = isMissingWallet({
        type: it.type,
        walletId: resolvedWalletId,
        destinationWalletId: it.destinationWalletId,
      });
      const walletLabel =
        it.type === 'pindah_dana' && (resolvedWalletName || it.destinationWalletName)
          ? ` · ${resolvedWalletName ?? '?'} → ${it.destinationWalletName ?? '?'}`
          : resolvedWalletName
            ? ` · ${resolvedWalletName}`
            : '';
      if (missingWallet) {
        return `${it.categoryName ?? 'Pindah Dana'} — pilih dompet sebelum simpan`;
      }
      return res.canAutoSave
        ? `${it.categoryName ?? 'Pindah Dana'}${walletLabel} · ${formatRupiah(it.amount)}`
        : `${it.categoryName ?? 'Tanpa Kategori'}${walletLabel} — pratinjau sebelum simpan`;
    }
    return `${res.items.length} item siap diproses`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, input, drafts, todayWib, activeWallets, defaultWalletId, walletById, walletRequired]);

  async function handleParseAndSubmit() {
    const trimmed = input.trim();
    if (!trimmed || submitting) return;

    const categories = data?.categories ?? [];
    const keywords = data?.keywords ?? [];
    const result = parseChatInput(trimmed, categories, keywords, todayWib, activeWallets);
    if (result.items.length === 0) return;

    const hasMissingWallet = result.items.some((item) =>
      isMissingWallet({
        type: item.type,
        walletId: item.walletId ?? (defaultWalletId || null),
        destinationWalletId: item.destinationWalletId,
      })
    );

    if (result.canAutoSave && !hasMissingWallet) {
      setSubmitting(true);
      try {
        const uid = await resolveAuthenticatedUserId(data?.userId);
        const inserted = await insertTransactions(
          uid,
          result.items.map((item) => ({
            type: item.type,
            amount: item.amount!,
            description: item.description,
            raw_input: item.rawInput,
            category_id:
              item.type === 'pindah_dana'
                ? null
                : item.categoryId ?? fallbackCategory?.id ?? null,
            wallet_id: item.walletId ?? (defaultWalletId || null),
            destination_wallet_id:
              item.type === 'pindah_dana' ? item.destinationWalletId : null,
            payment_method: item.paymentMethod,
            tx_date: item.txDate,
            split_group_id: item.splitGroupId,
          })),
          fallbackCategory?.id ?? null
        );
        setInput('');
        await refresh();
        const first = inserted[0];
        const summaryText =
          inserted.length === 1
            ? `Tersimpan: ${first.description} ${formatRupiah(first.amount)}`
            : `Tersimpan ${inserted.length} transaksi`;
        showToast({
          text: summaryText,
          actionLabel: first ? 'Ubah' : undefined,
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

    setDrafts(
      result.items.map((item) => {
        const resolvedWalletId = item.walletId ?? (defaultWalletId || null);
        return {
          ...item,
          walletId: resolvedWalletId,
          walletName: resolvedWalletId
            ? walletById.get(resolvedWalletId)?.name ?? item.walletName
            : null,
          categoryId:
            item.type === 'pindah_dana'
              ? null
              : item.categoryId ?? fallbackCategory?.id ?? null,
          categoryName:
            item.type === 'pindah_dana'
              ? null
              : item.categoryName ?? fallbackCategory?.name ?? 'Tanpa Kategori',
          amountInput: item.amount ? String(item.amount) : '',
          saveKeyword: false,
          keywordText: suggestKeyword(item.description),
        };
      })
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
    drafts.every(
      (d) =>
        d.amount !== null &&
        d.amount > 0 &&
        !d.validationError &&
        !isMissingWallet(d)
    );

  async function handleConfirmDrafts() {
    if (!drafts || !canConfirmDrafts || submitting) return;
    setSubmitting(true);
    try {
      const uid = await resolveAuthenticatedUserId(data?.userId);
      const inserted = await insertTransactions(
        uid,
        drafts.map((d) => ({
          type: d.type,
          amount: d.amount!,
          description: d.description,
          raw_input: d.rawInput,
          category_id:
            d.type === 'pindah_dana'
              ? null
              : d.categoryId || fallbackCategory?.id || null,
          wallet_id: d.walletId || null,
          destination_wallet_id:
            d.type === 'pindah_dana' ? d.destinationWalletId || null : null,
          payment_method: d.type === 'pindah_dana' ? null : d.paymentMethod,
          tx_date: d.txDate,
          split_group_id: d.splitGroupId,
        })),
        fallbackCategory?.id ?? null
      );

      for (const d of drafts) {
        const targetCatId = d.categoryId || fallbackCategory?.id;
        if (d.saveKeyword && targetCatId && d.keywordText.trim()) {
          await upsertCategoryKeyword(uid, targetCatId, d.keywordText.trim(), 0);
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

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void handleParseAndSubmit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleParseAndSubmit();
    }
  }

  return (
    <div className="sticky bottom-[4.5rem] z-20 space-y-2 md:bottom-4">
      {drafts && (
        <div
          className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-lg"
          role="region"
          aria-label="Konfirmasi transaksi"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--status-warning)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                Konfirmasi Transaksi
              </h2>
            </div>
            <span className="text-xs text-[var(--ink-muted)]">
              Cek kategori atau nominal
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
                      className={`h-11 w-28 rounded-xl border bg-[var(--bg-surface)] px-2.5 text-right text-sm font-semibold tabular-nums ${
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
                  <div className="mt-2.5 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`cat-${item.tempId}`}
                        className="shrink-0 text-xs font-medium text-[var(--ink-secondary)]"
                      >
                        Kategori
                      </label>
                      <select
                        id={`cat-${item.tempId}`}
                        value={item.categoryId ?? fallbackCategory?.id ?? ''}
                        onChange={(e) =>
                          updateDraft(item.tempId, { categoryId: e.target.value })
                        }
                        className="h-11 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)]"
                      >
                        {activeCategories.length === 0 ? (
                          <option value="">Tanpa Kategori</option>
                        ) : (
                          activeCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    {item.isCategoryUnknown && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-xs text-[var(--ink-secondary)]">
                          <input
                            type="checkbox"
                            checked={item.saveKeyword}
                            onChange={(e) =>
                              updateDraft(item.tempId, { saveKeyword: e.target.checked })
                            }
                            className="h-4 w-4 accent-[var(--brand-emerald)]"
                          />
                          <span>Ingat kata kunci ini</span>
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
                            className="h-10 w-36 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--ink-primary)]"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}
                {activeWallets.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`wallet-${item.tempId}`}
                          className="shrink-0 text-xs font-medium text-[var(--ink-secondary)]"
                        >
                          {item.type === 'income' ? 'Masuk ke' : 'Sumber'}
                        </label>
                        <select
                          id={`wallet-${item.tempId}`}
                          value={item.walletId ?? ''}
                          onChange={(e) =>
                            updateDraft(item.tempId, {
                              walletId: e.target.value || null,
                              walletName: e.target.value
                                ? walletById.get(e.target.value)?.name ?? null
                                : null,
                            })
                          }
                          className={`h-10 flex-1 rounded-xl border bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] ${
                            !item.walletId
                              ? 'border-[var(--status-danger)]'
                              : 'border-[var(--border-strong)]'
                          }`}
                        >
                          <option value="">Pilih dompet *</option>
                          {activeWallets.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {item.type === 'pindah_dana' && (
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`dest-wallet-${item.tempId}`}
                            className="shrink-0 text-xs font-medium text-[var(--ink-secondary)]"
                          >
                            Tujuan
                          </label>
                          <select
                            id={`dest-wallet-${item.tempId}`}
                            value={item.destinationWalletId ?? ''}
                            onChange={(e) =>
                              updateDraft(item.tempId, {
                                destinationWalletId: e.target.value || null,
                                destinationWalletName: e.target.value
                                  ? walletById.get(e.target.value)?.name ?? null
                                  : null,
                              })
                            }
                            className={`h-10 flex-1 rounded-xl border bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] ${
                              !item.destinationWalletId ||
                              item.destinationWalletId === item.walletId
                                ? 'border-[var(--status-danger)]'
                                : 'border-[var(--border-strong)]'
                            }`}
                          >
                            <option value="">Pilih tujuan *</option>
                            {activeWallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {isMissingWallet(item) && (
                      <p className="flex items-center gap-1 text-xs font-medium text-[var(--status-danger)]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {!item.walletId
                          ? 'Wajib pilih dompet sumber sebelum menyimpan.'
                          : item.destinationWalletId === item.walletId
                            ? 'Dompet sumber dan tujuan tidak boleh sama.'
                            : 'Wajib pilih dompet tujuan untuk pindah dana.'}
                      </p>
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
              className="h-11 rounded-xl border border-[var(--border-strong)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!canConfirmDrafts || submitting}
              onClick={() => void handleConfirmDrafts()}
              className="h-11 rounded-xl bg-[var(--accent-primary)] px-5 text-xs font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </div>
      )}

      {/* Quick chips + compact default wallet selector OR live parsing hint */}
      {!drafts && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {activeWallets.length > 0 && (
            <label className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-2.5 pr-1.5 text-xs font-medium text-[var(--ink-primary)]">
              <WalletIcon className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <select
                aria-label="Pilih dompet sumber default"
                value={defaultWalletId}
                onChange={(e) => setDefaultWalletId(e.target.value)}
                className="bg-transparent pr-1 text-xs font-semibold text-[var(--ink-primary)] focus:outline-none"
              >
                <option value="">Auto dompet</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {liveHint ? (
            <span className="inline-flex h-8 shrink-0 items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium tabular-nums text-[var(--ink-secondary)]">
              {liveHint}
            </span>
          ) : (
            quickChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => setInput(chip.value)}
                className="inline-flex h-8 shrink-0 items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                {chip.label}
              </button>
            ))
          )}
        </div>
      )}

      <form
        onSubmit={handleFormSubmit}
        className="flex items-end gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-sm transition-colors focus-within:border-[var(--ink-muted)]"
      >
        <button
          type="button"
          onClick={onOpenManual}
          aria-label="Input transaksi manual"
          title="Input manual"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </button>

        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          enterKeyHint="send"
          aria-label="Catat transaksi cepat"
          placeholder='Tulis cepat: "Makan 50rb qris bca"'
          className="max-h-28 min-h-12 flex-1 resize-none bg-transparent py-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-0 focus-visible:outline-none"
        />

        <button
          type="submit"
          disabled={!input.trim() || submitting}
          aria-label="Kirim transaksi"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-on-primary)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <SendHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
