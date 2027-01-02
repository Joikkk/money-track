'use client';

import { ArrowLeftRight, CheckCircle2, HandCoins } from 'lucide-react';
import { formatShortDateId } from '@/lib/date';
import { formatRupiah } from '@/lib/format';
import type { Category, Transaction } from '@/lib/types';

interface TransactionRowProps {
  tx: Transaction;
  category?: Category;
  walletName?: string;
  destinationWalletName?: string;
  showDate?: boolean;
  onSelect: (tx: Transaction) => void;
}

export function TransactionRow({
  tx,
  category,
  walletName,
  destinationWalletName,
  showDate = true,
  onSelect,
}: TransactionRowProps) {
  const isIncome = tx.type === 'income';
  const isTalangin = tx.type === 'talangin';
  const isPindah = tx.type === 'pindah_dana';

  const amountPrefix = isIncome ? '+' : isPindah ? '' : '-';
  const amountColor = isIncome
    ? 'text-[var(--status-safe)]'
    : isPindah
      ? 'text-[var(--ink-secondary)]'
      : isTalangin
        ? 'text-[var(--status-info)]'
        : 'text-[var(--ink-primary)]';

  const walletBadge = isPindah
    ? walletName || destinationWalletName
      ? `${walletName ?? '?'} → ${destinationWalletName ?? '?'}`
      : null
    : walletName ?? null;

  return (
    <button
      type="button"
      onClick={() => onSelect(tx)}
      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)]"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
          aria-hidden="true"
        >
          {isPindah ? (
            <ArrowLeftRight className="h-4 w-4 text-[var(--ink-secondary)]" />
          ) : isTalangin ? (
            <HandCoins className="h-4 w-4 text-[var(--status-info)]" />
          ) : (
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: category?.color ?? '#64748B' }}
            />
          )}
        </span>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium text-[var(--ink-primary)]">
              {tx.description}
            </span>
            {isTalangin && (
              <span
                className={
                  tx.is_reimbursed
                    ? 'inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--status-safe-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--status-safe)]'
                    : 'inline-flex shrink-0 items-center rounded-md bg-[var(--status-info-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--status-info)]'
                }
              >
                {tx.is_reimbursed ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Lunas
                  </>
                ) : (
                  'Talangin'
                )}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-muted)]">
            <span>{isPindah ? 'Pindah Dana' : (category?.name ?? 'Lainnya')}</span>
            {walletBadge && (
              <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-primary)]">
                {walletBadge}
              </span>
            )}
            {tx.payment_method && (
              <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                {tx.payment_method}
              </span>
            )}
            {showDate && <span className="tabular-nums">{formatShortDateId(tx.tx_date)}</span>}
          </div>
        </div>
      </div>

      <span className={`shrink-0 text-sm font-semibold tabular-nums ${amountColor}`}>
        {amountPrefix}
        {formatRupiah(tx.amount)}
      </span>
    </button>
  );
}
