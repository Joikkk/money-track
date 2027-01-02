'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  getFallbackCategory,
  insertTransactions,
  resolveAuthenticatedUserId,
} from '@/lib/db';
import {
  PAYMENT_METHODS,
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  type PaymentMethod,
  type TransactionType,
} from '@/lib/types';
import { SheetDialog } from './SheetDialog';
import { useWorkspace } from './WorkspaceProvider';

interface ManualTxSheetProps {
  open: boolean;
  onClose: () => void;
}

export function ManualTxSheet({ open, onClose }: ManualTxSheetProps) {
  const { data, todayWib, refresh, showToast } = useWorkspace();
  const activeCategories = useMemo(
    () => (data?.categories ?? []).filter((c) => !c.archived_at),
    [data?.categories]
  );

  const activeWallets = useMemo(
    () => (data?.wallets ?? []).filter((w) => !w.archived_at),
    [data?.wallets]
  );

  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [destinationWalletId, setDestinationWalletId] = useState('');
  const [txDate, setTxDate] = useState(todayWib);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType('expense');
    setAmountStr('');
    setDescription('');
    setWalletId('');
    setDestinationWalletId('');
    setTxDate(todayWib);
    setPaymentMethod('');
    setError(null);
    const defaultCat =
      activeCategories.find((c) => c.name.toLowerCase() === 'makanan & minuman') ??
      getFallbackCategory(activeCategories) ??
      activeCategories[0];
    setCategoryId(defaultCat?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, todayWib]);

  // Keep categoryId populated if categories arrive asynchronously after sheet opens
  useEffect(() => {
    if (!open || categoryId || activeCategories.length === 0) return;
    const defaultCat =
      activeCategories.find((c) => c.name.toLowerCase() === 'makanan & minuman') ??
      getFallbackCategory(activeCategories) ??
      activeCategories[0];
    if (defaultCat) setCategoryId(defaultCat.id);
  }, [open, categoryId, activeCategories]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const amount = Number(amountStr.replace(/[^\d]/g, ''));
    if (!amount || amount <= 0) {
      setError('Nominal wajib lebih dari Rp0.');
      return;
    }
    if (!description.trim()) {
      setError('Deskripsi wajib diisi.');
      return;
    }
    if (activeWallets.length > 0 && !walletId) {
      setError('Wajib pilih dompet sumber.');
      return;
    }
    if (type === 'pindah_dana' && activeWallets.length > 0 && !destinationWalletId) {
      setError('Wajib pilih dompet tujuan untuk pindah dana.');
      return;
    }
    if (type === 'pindah_dana' && walletId && destinationWalletId && walletId === destinationWalletId) {
      setError('Dompet sumber dan tujuan tidak boleh sama.');
      return;
    }

    const fallbackCat = getFallbackCategory(activeCategories);
    const resolvedCatId =
      type === 'pindah_dana' ? null : categoryId || fallbackCat?.id || null;

    setSaving(true);
    setError(null);
    try {
      const uid = await resolveAuthenticatedUserId(data?.userId);
      await insertTransactions(
        uid,
        [
          {
            type,
            amount,
            description: description.trim(),
            raw_input: `[manual] ${description.trim()} ${amount}`,
            category_id: resolvedCatId,
            wallet_id: walletId || null,
            destination_wallet_id: type === 'pindah_dana' ? destinationWalletId || null : null,
            payment_method: type === 'pindah_dana' ? null : paymentMethod || null,
            tx_date: txDate,
          },
        ],
        fallbackCat?.id ?? null
      );
      onClose();
      await refresh();
      showToast({ text: 'Transaksi manual tersimpan.' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SheetDialog
      open={open}
      onClose={onClose}
      title="Input Transaksi Manual"
      subtitle="Isi detail terstruktur jika tidak menggunakan chat cepat."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TRANSACTION_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setType(t);
                if (t === 'income') {
                  const inc = activeCategories.find((c) => c.name.toLowerCase() === 'pemasukan');
                  if (inc) setCategoryId(inc.id);
                }
              }}
              className={
                type === t
                  ? 'h-9 rounded-xl bg-[var(--accent-primary)] px-2.5 text-xs font-semibold text-[var(--accent-on-primary)]'
                  : 'h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
              }
            >
              {TRANSACTION_TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="manual-amount" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Nominal (Rp)
            </label>
            <input
              id="manual-amount"
              type="text"
              inputMode="numeric"
              placeholder="50000"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value.replace(/[^\d]/g, ''))}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
              required
            />
          </div>

          <div>
            <label htmlFor="manual-date" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Tanggal
            </label>
            <input
              id="manual-date"
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="manual-desc" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
            Deskripsi
          </label>
          <input
            id="manual-desc"
            type="text"
            placeholder="Makan siang warteg"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
            required
          />
        </div>

        {type !== 'pindah_dana' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="manual-cat" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Kategori
              </label>
              <select
                id="manual-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-pm" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Metode bayar (opsional)
              </label>
              <select
                id="manual-pm"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
              >
                <option value="">Tidak dicatat</option>
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {activeWallets.length > 0 && (
          <div className={`grid grid-cols-1 gap-3 ${type === 'pindah_dana' ? 'sm:grid-cols-2' : ''}`}>
            <div>
              <label htmlFor="manual-wallet" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                {type === 'income' ? 'Dompet tujuan (opsional)' : 'Dompet sumber (opsional)'}
              </label>
              <select
                id="manual-wallet"
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
              >
                <option value="">Tidak dipilih</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            {type === 'pindah_dana' && (
              <div>
                <label htmlFor="manual-dest-wallet" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  Dompet tujuan
                </label>
                <select
                  id="manual-dest-wallet"
                  value={destinationWalletId}
                  onChange={(e) => setDestinationWalletId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
                >
                  <option value="">Pilih tujuan</option>
                  {activeWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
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
            className="h-11 rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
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
