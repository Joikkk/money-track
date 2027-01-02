'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { deleteTransaction, updateTransaction } from '@/lib/db';
import {
  PAYMENT_METHODS,
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  type PaymentMethod,
  type TransactionType,
} from '@/lib/types';
import { ConfirmDialog, SheetDialog } from './SheetDialog';
import { useWorkspace } from './WorkspaceProvider';

export function EditTxSheet() {
  const { data, editingTx, setEditingTx, refresh, showToast } = useWorkspace();
  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [destinationWalletId, setDestinationWalletId] = useState('');
  const [txDate, setTxDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [isReimbursed, setIsReimbursed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeCategories = (data?.categories ?? []).filter((c) => !c.archived_at);
  const activeWallets = (data?.wallets ?? []).filter((w) => !w.archived_at);

  useEffect(() => {
    if (!editingTx) return;
    setType(editingTx.type);
    setAmountStr(String(editingTx.amount));
    setDescription(editingTx.description);
    setCategoryId(editingTx.category_id ?? activeCategories[0]?.id ?? '');
    setWalletId(editingTx.wallet_id ?? '');
    setDestinationWalletId(editingTx.destination_wallet_id ?? '');
    setTxDate(editingTx.tx_date);
    setPaymentMethod(editingTx.payment_method ?? '');
    setIsReimbursed(editingTx.is_reimbursed);
    setError(null);
    setConfirmOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTx]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!editingTx) return;

    const amount = Number(amountStr.replace(/[^\d]/g, ''));
    if (!amount || amount <= 0) {
      setError('Nominal harus lebih dari Rp0.');
      return;
    }
    if (!description.trim()) {
      setError('Deskripsi tidak boleh kosong.');
      return;
    }
    if (type !== 'pindah_dana' && !categoryId) {
      setError('Pilih kategori terlebih dahulu.');
      return;
    }
    if (type === 'pindah_dana' && walletId && destinationWalletId && walletId === destinationWalletId) {
      setError('Dompet sumber dan tujuan tidak boleh sama.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateTransaction(editingTx.id, {
        type,
        amount,
        description: description.trim(),
        category_id: type === 'pindah_dana' ? null : categoryId,
        wallet_id: walletId || null,
        destination_wallet_id: type === 'pindah_dana' ? destinationWalletId || null : null,
        payment_method: type === 'pindah_dana' ? null : paymentMethod || null,
        tx_date: txDate,
        is_reimbursed: type === 'talangin' ? isReimbursed : false,
      });
      setEditingTx(null);
      await refresh();
      showToast({ text: 'Transaksi berhasil diperbarui.' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editingTx) return;
    setDeleting(true);
    try {
      await deleteTransaction(editingTx.id);
      setConfirmOpen(false);
      setEditingTx(null);
      await refresh();
      showToast({ text: 'Transaksi dihapus permanen.' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus transaksi.');
      setConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <SheetDialog
        open={Boolean(editingTx)}
        onClose={() => setEditingTx(null)}
        title="Ubah Transaksi"
        subtitle={editingTx ? `Input asli: ${editingTx.raw_input}` : undefined}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="edit-tx-type" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Tipe transaksi
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Tipe transaksi">
              {TRANSACTION_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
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
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-tx-amount" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Nominal (Rp)
              </label>
              <input
                id="edit-tx-amount"
                type="text"
                inputMode="numeric"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value.replace(/[^\d]/g, ''))}
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
                required
              />
            </div>

            <div>
              <label htmlFor="edit-tx-date" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Tanggal
              </label>
              <input
                id="edit-tx-date"
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-tx-desc" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
              Deskripsi
            </label>
            <input
              id="edit-tx-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
              required
            />
          </div>

          {type !== 'pindah_dana' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-tx-category" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  Kategori
                </label>
                <select
                  id="edit-tx-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
                >
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  {editingTx?.category_id &&
                    !activeCategories.some((c) => c.id === editingTx.category_id) && (
                      <option value={editingTx.category_id}>
                        {data?.categories.find((c) => c.id === editingTx.category_id)?.name ??
                          'Kategori diarsipkan'}
                      </option>
                    )}
                </select>
              </div>

              <div>
                <label htmlFor="edit-tx-pm" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  Metode bayar (opsional)
                </label>
                <select
                  id="edit-tx-pm"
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

          {(activeWallets.length > 0 || editingTx?.wallet_id || editingTx?.destination_wallet_id) && (
            <div className={`grid grid-cols-1 gap-3 ${type === 'pindah_dana' ? 'sm:grid-cols-2' : ''}`}>
              <div>
                <label htmlFor="edit-tx-wallet" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  {type === 'income' ? 'Dompet tujuan (opsional)' : 'Dompet sumber (opsional)'}
                </label>
                <select
                  id="edit-tx-wallet"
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
                  {editingTx?.wallet_id &&
                    !activeWallets.some((w) => w.id === editingTx.wallet_id) && (
                      <option value={editingTx.wallet_id}>
                        {data?.wallets.find((w) => w.id === editingTx.wallet_id)?.name ??
                          'Dompet diarsipkan'}
                      </option>
                    )}
                </select>
              </div>

              {type === 'pindah_dana' && (
                <div>
                  <label htmlFor="edit-tx-dest-wallet" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Dompet tujuan
                  </label>
                  <select
                    id="edit-tx-dest-wallet"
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
                    {editingTx?.destination_wallet_id &&
                      !activeWallets.some((w) => w.id === editingTx.destination_wallet_id) && (
                        <option value={editingTx.destination_wallet_id}>
                          {data?.wallets.find((w) => w.id === editingTx.destination_wallet_id)?.name ??
                            'Dompet diarsipkan'}
                        </option>
                      )}
                  </select>
                </div>
              )}
            </div>
          )}

          {type === 'talangin' && (
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <span className="text-sm font-medium text-[var(--ink-primary)]">
                Sudah dilunasi (Lunas)
              </span>
              <input
                type="checkbox"
                checked={isReimbursed}
                onChange={(e) => setIsReimbursed(e.target.checked)}
                className="h-4 w-4 accent-[var(--status-safe)]"
              />
            </label>
          )}

          {error && (
            <p className="text-xs font-medium text-[var(--status-danger)]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 text-sm font-medium text-[var(--status-danger)]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Hapus
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingTx(null)}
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
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleDelete}
        title="Hapus transaksi ini?"
        description="Transaksi akan dihapus permanen dari database dan tidak dapat dikembalikan."
        confirmLabel="Hapus permanen"
        loading={deleting}
      />
    </>
  );
}
