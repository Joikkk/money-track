'use client';

import { useMemo, useState } from 'react';
import { formatDateHeaderId, getDaysInMonth } from '@/lib/date';
import { formatCompactRupiah, formatRupiah } from '@/lib/format';
import type { Category, Transaction, Wallet } from '@/lib/types';
import { SheetDialog } from './SheetDialog';
import { TransactionRow } from './TransactionRow';

interface RekapCalendarProps {
  periodMonth: string; // YYYY-MM-01
  todayWib: string;
  transactions: Transaction[];
  catMap: Map<string, Category>;
  walletMap: Map<string, Wallet>;
  onSelectTx: (tx: Transaction) => void;
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

interface DayCell {
  dateStr: string;
  dayNum: number;
  expenseTotal: number;
  incomeTotal: number;
  items: Transaction[];
}

function getMondayStartOffset(periodMonth: string): number {
  const [y, m] = periodMonth.split('-').map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7; // 0=Mon..6=Sun
}

function getIntensityClass(amount: number, maxAmount: number): string {
  if (amount <= 0 || maxAmount <= 0) {
    return 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)]';
  }
  const ratio = amount / maxAmount;
  if (ratio >= 0.7) {
    return 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]';
  }
  if (ratio >= 0.35) {
    return 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]';
  }
  return 'border-[var(--border-strong)] bg-[var(--status-safe-bg)] text-[var(--status-safe)]';
}

export function RekapCalendar({
  periodMonth,
  todayWib,
  transactions,
  catMap,
  walletMap,
  onSelectTx,
}: RekapCalendarProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const { leadingBlanks, cells, maxExpense, monthTotalExpense } = useMemo(() => {
    const daysCount = getDaysInMonth(periodMonth);
    const blanks = getMondayStartOffset(periodMonth);
    const prefix = periodMonth.slice(0, 7);

    const byDate = new Map<string, { expense: number; income: number; items: Transaction[] }>();
    for (const tx of transactions) {
      const entry = byDate.get(tx.tx_date) ?? { expense: 0, income: 0, items: [] };
      entry.items.push(tx);
      if (tx.type === 'expense') entry.expense += tx.amount;
      if (tx.type === 'income') entry.income += tx.amount;
      byDate.set(tx.tx_date, entry);
    }

    const list: DayCell[] = [];
    let maxExp = 0;
    let sumExp = 0;

    for (let d = 1; d <= daysCount; d++) {
      const dd = String(d).padStart(2, '0');
      const dateStr = `${prefix}-${dd}`;
      const info = byDate.get(dateStr);
      const expenseTotal = info?.expense ?? 0;
      const incomeTotal = info?.income ?? 0;
      if (expenseTotal > maxExp) maxExp = expenseTotal;
      sumExp += expenseTotal;
      list.push({
        dateStr,
        dayNum: d,
        expenseTotal,
        incomeTotal,
        items: info?.items ?? [],
      });
    }

    return {
      leadingBlanks: blanks,
      cells: list,
      maxExpense: maxExp,
      monthTotalExpense: sumExp,
    };
  }, [periodMonth, transactions]);

  const activeCell = useMemo(
    () => (selectedDate ? cells.find((c) => c.dateStr === selectedDate) ?? null : null),
    [cells, selectedDate]
  );

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Peta Aktivitas Harian
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Ketuk tanggal untuk melihat rincian transaksi
            </p>
          </div>
          <span className="text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
            Total: {formatRupiah(monthTotalExpense)}
          </span>
        </div>

        {/* Weekday header */}
        <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center">
          {WEEKDAYS.map((day) => (
            <span
              key={day}
              className="py-1 text-[11px] font-semibold text-[var(--ink-muted)]"
            >
              {day}
            </span>
          ))}
        </div>

        {/* Date cells */}
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: leadingBlanks }).map((_, idx) => (
            <div key={`blank-${idx}`} className="h-14 sm:h-16" aria-hidden="true" />
          ))}

          {cells.map((cell) => {
            const isToday = cell.dateStr === todayWib;
            const hasTx = cell.items.length > 0;
            const intensity = getIntensityClass(cell.expenseTotal, maxExpense);

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => setSelectedDate(cell.dateStr)}
                aria-label={`${cell.dateStr}, pengeluaran ${formatRupiah(cell.expenseTotal)}, ${cell.items.length} transaksi`}
                className={`relative flex h-14 flex-col items-center justify-between rounded-xl border p-1.5 text-center transition-colors hover:border-[var(--ink-muted)] sm:h-16 sm:p-2 ${intensity} ${
                  isToday ? 'ring-1 ring-[var(--ink-primary)]' : ''
                }`}
              >
                <span className="flex w-full items-center justify-between text-[11px] font-bold tabular-nums leading-none">
                  <span>{cell.dayNum}</span>
                  {hasTx && (
                    <span className="text-[9px] font-medium opacity-75">
                      {cell.items.length}
                    </span>
                  )}
                </span>

                {cell.expenseTotal > 0 ? (
                  <span className="w-full truncate text-[10px] font-semibold tabular-nums leading-tight sm:text-[11px]">
                    {formatCompactRupiah(cell.expenseTotal)}
                  </span>
                ) : cell.incomeTotal > 0 ? (
                  <span className="w-full truncate text-[10px] font-semibold tabular-nums leading-tight text-[var(--status-safe)] sm:text-[11px]">
                    +{formatCompactRupiah(cell.incomeTotal)}
                  </span>
                ) : (
                  <span className="text-[10px] opacity-35">·</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Intensity Legend */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--ink-muted)]">
          <span>Intensitas pengeluaran</span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)]" />
              Rp0
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-[var(--border-strong)] bg-[var(--status-safe-bg)]" />
              Rendah
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]" />
              Sedang
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]" />
              Tinggi
            </span>
          </div>
        </div>
      </div>

      <SheetDialog
        open={Boolean(activeCell)}
        onClose={() => setSelectedDate(null)}
        title={activeCell ? formatDateHeaderId(activeCell.dateStr, todayWib) : ''}
        subtitle={
          activeCell
            ? `${activeCell.items.length} transaksi · Pengeluaran ${formatRupiah(activeCell.expenseTotal)}`
            : undefined
        }
      >
        {activeCell && activeCell.items.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--ink-muted)]">
            Tidak ada transaksi tercatat pada tanggal ini.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {(activeCell?.items ?? []).map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                category={tx.category_id ? catMap.get(tx.category_id) : undefined}
                walletName={tx.wallet_id ? walletMap.get(tx.wallet_id)?.name : undefined}
                destinationWalletName={
                  tx.destination_wallet_id
                    ? walletMap.get(tx.destination_wallet_id)?.name
                    : undefined
                }
                showDate={false}
                onSelect={(selected) => {
                  setSelectedDate(null);
                  onSelectTx(selected);
                }}
              />
            ))}
          </div>
        )}
      </SheetDialog>
    </div>
  );
}
