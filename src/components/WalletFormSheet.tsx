'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { archiveOrDeleteWallet, saveWallet } from '@/lib/db';
import {
  WALLET_TYPES,
  WALLET_TYPE_LABELS,
  type Wallet,
  type WalletType,
} from '@/lib/types';
import { ConfirmDialog, SheetDialog } from './SheetDialog';
import { useWorkspace } from './WorkspaceProvider';

const WALLET_COLORS = [
  '#0060AF', // BCA Blue
  '#0F766E', // SeaBank / Teal
  '#6D28D9', // Krom / Violet
  '#00AA13', // GoPay Green
  '#EA580C', // ShopeePay Orange
  '#10B981', // Cash Emerald
  '#0F172A', // Slate Dark
  '#E11D48', // Rose
] as const;

const QUICK_WALLET_PRESETS: Array<{ name: string; type: WalletType; color: string }> = [
  { name: 'BCA', type: 'bank', color: '#0060AF' },
  { name: 'Krom Bank', type: 'bank', color: '#6D28D9' },
  { name: 'SeaBank', type: 'bank', color: '#EA580C' },
  { name: 'GoPay', type: 'e-wallet', color: '#00AA13' },
  { name: 'ShopeePay', type: 'e-wallet', color: '#EA580C' },
  { name: 'Cash', type: 'cash', color: '#10B981' },
];

interface WalletFormSheetProps {
  open: boolean;
  editingWallet: Wallet | null;
  onClose: () => void;
}

export function WalletFormSheet({
  open,
  editingWallet,
  onClose,
}: WalletFormSheetProps) {
  const { data, refresh, showToast } = useWorkspace();
  const [name, setName] = useState('');
  const [type, setType] = useState<WalletType>('bank');
  const [balanceStr, setBalanceStr] = useState('');
  const [color, setColor] = useState<string>(WALLET_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingWallet) {
      setName(editingWallet.name);
      setType(editingWallet.type);
      setBalanceStr(String(editingWallet.balance));
      setColor(editingWallet.color || WALLET_COLORS[0]);
    } else {
      setName('');
      setType('bank');
      setBalanceStr('');
      setColor(WALLET_COLORS[0]);
    }
    setError(null);
    setConfirmOpen(false);
  }, [open, editingWallet]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const cleanName = name.trim();
    if (!cleanName) {
      setError('Nama dompet wajib diisi.');
      return;
    }

    const cleanedNum = balanceStr.replace(/[^\d-]/g, '');
    const balance = cleanedNum === '' || cleanedNum === '-' ? 0 : Number(cleanedNum);
    if (!Number.isFinite(balance)) {
      setError('Nominal saldo tidak valid.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await saveWallet({
        userId: data?.userId,
        existingId: editingWallet?.id,
        name: cleanName,
        type,
        balance,
        color,
        existingWallets: data?.wallets ?? [],
      });
      onClose();
      await refresh();
      showToast({
        text: editingWallet ? `Dompet ${cleanName} diperbarui.` : `Dompet ${cleanName} ditambahkan.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan dompet.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editingWallet || deleting) return;
    setDeleting(true);
    try {
      const outcome = await archiveOrDeleteWallet(editingWallet.id);
      setConfirmOpen(false);
      onClose();
      await refresh();
      showToast({
        text:
          outcome === 'archived'
            ? `Dompet ${editingWallet.name} diarsipkan (riwayat transaksi tetap aman).`
            : `Dompet ${editingWallet.name} dihapus.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus dompet.');
      setConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <SheetDialog
        open={open}
        onClose={onClose}
        title={editingWallet ? 'Ubah Dompet' : 'Tambah Dompet'}
        subtitle="Kelola rekening bank, e-wallet, atau uang tunai."
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {!editingWallet && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                Pilih cepat
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_WALLET_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setName(preset.name);
                      setType(preset.type);
                      setColor(preset.color);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: preset.color }}
                      aria-hidden="true"
                    />
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="wallet-name"
              className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
            >
              Nama dompet / rekening
            </label>
            <input
              id="wallet-name"
              type="text"
              placeholder="Contoh: BCA, Krom Bank, GoPay, Cash"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
              required
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--ink-secondary)]">
              Jenis dompet
            </p>
            <div className="grid grid-cols-3 gap-2">
              {WALLET_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={
                    type === t
                      ? 'h-11 rounded-xl bg-[var(--accent-primary)] text-xs font-semibold text-[var(--accent-on-primary)]'
                      : 'h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
                  }
                >
                  {WALLET_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="wallet-balance"
              className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
            >
              {editingWallet ? 'Saldo saat ini (Rp)' : 'Saldo awal (Rp)'}
            </label>
            <input
              id="wallet-balance"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={balanceStr}
              onChange={(e) => setBalanceStr(e.target.value.replace(/[^\d-]/g, ''))}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--ink-secondary)]">
              Warna kartu
            </p>
            <div className="flex flex-wrap gap-2">
              {WALLET_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Warna ${hex}`}
                  onClick={() => setColor(hex)}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform ${
                    color === hex
                      ? 'scale-110 border-[var(--ink-primary)]'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-[var(--status-danger)]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingWallet ? (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 text-sm font-medium text-[var(--status-danger)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Hapus
              </button>
            ) : (
              <span />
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
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleDelete}
        title={`Hapus dompet ${editingWallet?.name ?? ''}?`}
        description="Jika dompet pernah dipakai di transaksi, dompet akan diarsipkan agar riwayat tetap utuh."
        confirmLabel="Hapus / Arsipkan"
        loading={deleting}
      />
    </>
  );
}
