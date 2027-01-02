'use client';

import { Suspense, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { CalendarDays, CheckCircle2, Download, HandCoins, List } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { RekapCalendar } from '@/components/RekapCalendar';
import { TransactionRow } from '@/components/TransactionRow';
import type { WeeklyBarPoint } from '@/components/WeeklyBarChart';

const WeeklyBarChart = dynamic(
  () => import('@/components/WeeklyBarChart').then((m) => m.WeeklyBarChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-56 w-full animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
    ),
  }
);
import { useWorkspace } from '@/components/WorkspaceProvider';
import { buildCsvFilename, generateTransactionsCsv } from '@/lib/csv';
import {
  formatDateHeaderId,
  formatShortDateId,
  getDaysInMonth,
  getMonthEndDate,
} from '@/lib/date';
import { markTalanginReimbursed } from '@/lib/db';
import { formatRupiah } from '@/lib/format';
import {
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  type Transaction,
  type TransactionType,
} from '@/lib/types';

type RekapTab = 'harian' | 'mingguan' | 'talangin';

function getWeekOfMonth(dateStr: string): number {
  const day = Number(dateStr.slice(8, 10));
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  if (day <= 28) return 4;
  return 5;
}

function RekapContent() {
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get('tab') as RekapTab | null) ?? 'harian';
  const [tab, setTab] = useState<RekapTab>(
    ['harian', 'mingguan', 'talangin'].includes(initialTab) ? initialTab : 'harian'
  );
  const [harianView, setHarianView] = useState<'list' | 'calendar'>('list');
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all');
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const { data, loading, periodMonth, todayWib, setEditingTx, refresh, showToast } =
    useWorkspace();

  const catMap = useMemo(
    () => new Map((data?.categories ?? []).map((c) => [c.id, c])),
    [data?.categories]
  );

  const walletMap = useMemo(
    () => new Map((data?.wallets ?? []).map((w) => [w.id, w])),
    [data?.wallets]
  );

  const dailyGroups = useMemo(() => {
    const txs = (data?.transactions ?? []).filter(
      (t) => typeFilter === 'all' || t.type === typeFilter
    );
    const map = new Map<string, { date: string; expenseSubtotal: number; items: Transaction[] }>();
    for (const tx of txs) {
      const existing = map.get(tx.tx_date);
      if (existing) {
        existing.items.push(tx);
        if (tx.type === 'expense') existing.expenseSubtotal += tx.amount;
      } else {
        map.set(tx.tx_date, {
          date: tx.tx_date,
          expenseSubtotal: tx.type === 'expense' ? tx.amount : 0,
          items: [tx],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [data?.transactions, typeFilter]);

  const { weeklyBars, categoryBreakdown, breakdownTotal } = useMemo(() => {
    const days = getDaysInMonth(periodMonth);
    const ranges: Array<[number, number]> = [
      [1, 7],
      [8, 14],
      [15, 21],
      [22, 28],
    ];
    if (days >= 29) ranges.push([29, days]);

    const totals = new Map<number, number>();
    const expenses = (data?.transactions ?? []).filter((t) => t.type === 'expense');

    for (const tx of expenses) {
      const w = getWeekOfMonth(tx.tx_date);
      totals.set(w, (totals.get(w) ?? 0) + tx.amount);
    }

    const bars: WeeklyBarPoint[] = ranges.map(([start, end], i) => {
      const w = i + 1;
      return {
        weekIndex: w,
        shortLabel: `M${w}`,
        label: `Minggu ${w} (tgl ${start}–${end})`,
        total: totals.get(w) ?? 0,
      };
    });

    const filteredExpenses =
      selectedWeek === null
        ? expenses
        : expenses.filter((t) => getWeekOfMonth(t.tx_date) === selectedWeek);

    const byCat = new Map<string, number>();
    let sum = 0;
    for (const tx of filteredExpenses) {
      const cid = tx.category_id ?? 'uncategorized';
      byCat.set(cid, (byCat.get(cid) ?? 0) + tx.amount);
      sum += tx.amount;
    }

    const breakdown = Array.from(byCat.entries())
      .map(([cid, amount]) => {
        const cat = catMap.get(cid);
        return {
          categoryId: cid,
          name: cat?.name ?? 'Lainnya',
          color: cat?.color ?? '#64748B',
          amount,
          percent: sum > 0 ? Math.round((amount / sum) * 100) : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    return { weeklyBars: bars, categoryBreakdown: breakdown, breakdownTotal: sum };
  }, [data?.transactions, periodMonth, selectedWeek, catMap]);

  const openTalangin = data?.openTalangin ?? [];
  const openTalanginTotal = openTalangin.reduce((acc, t) => acc + t.amount, 0);
  const settledTalanginMonth = (data?.transactions ?? []).filter(
    (t) => t.type === 'talangin' && t.is_reimbursed
  );

  async function handleMarkReimbursed(tx: Transaction) {
    setMarkingId(tx.id);
    try {
      await markTalanginReimbursed(tx.id, true);
      await refresh();
      showToast({ text: `${tx.description} ditandai Lunas.` });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : 'Gagal menandai lunas.',
        tone: 'error',
      });
    } finally {
      setMarkingId(null);
    }
  }

  function handleQuickCsvDownload() {
    if (!data) return;
    const start = periodMonth;
    const end = getMonthEndDate(periodMonth);
    const csv = generateTransactionsCsv(data.transactions, data.categories, start, end);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildCsvFilename(start, end);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast({ text: 'CSV bulan ini diunduh.' });
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              Rekap
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              Harian, mingguan, dan piutang talangin
            </p>
          </div>
          <div className="flex items-center gap-2">
            <MonthSwitcher />
            <button
              type="button"
              onClick={handleQuickCsvDownload}
              disabled={!data || data.transactions.length === 0}
              aria-label="Unduh CSV bulan ini"
              title="Unduh CSV bulan ini"
              className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">CSV</span>
            </button>
          </div>
        </header>

        {/* Sub-navigation tabs */}
        <div
          role="tablist"
          aria-label="Tampilan rekap"
          className="grid grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          {(
            [
              { id: 'harian', label: 'Harian' },
              { id: 'mingguan', label: 'Mingguan' },
              { id: 'talangin', label: `Talangin (${openTalangin.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={
                tab === item.id
                  ? 'h-11 rounded-lg bg-[var(--accent-primary)] text-xs font-semibold text-[var(--accent-on-primary)]'
                  : 'h-11 rounded-lg text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        {loading && !data ? (
          <div className="h-64 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
        ) : tab === 'harian' ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Mode tampilan harian"
                className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
              >
                <button
                  type="button"
                  onClick={() => setHarianView('list')}
                  aria-pressed={harianView === 'list'}
                  className={
                    harianView === 'list'
                      ? 'inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-on-primary)]'
                      : 'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>List</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHarianView('calendar')}
                  aria-pressed={harianView === 'calendar'}
                  className={
                    harianView === 'calendar'
                      ? 'inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-on-primary)]'
                      : 'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }
                >
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kalender</span>
                </button>
              </div>

              {harianView === 'list' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTypeFilter('all')}
                    className={
                      typeFilter === 'all'
                        ? 'h-10 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-on-primary)]'
                        : 'h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
                    }
                  >
                    Semua
                  </button>
                  {TRANSACTION_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={
                        typeFilter === t
                          ? 'h-10 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-on-primary)]'
                          : 'h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
                      }
                    >
                      {TRANSACTION_TYPE_LABELS[t]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {harianView === 'calendar' ? (
              <RekapCalendar
                periodMonth={periodMonth}
                todayWib={todayWib}
                transactions={data?.transactions ?? []}
                catMap={catMap}
                walletMap={walletMap}
                onSelectTx={setEditingTx}
              />
            ) : dailyGroups.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center">
                <p className="text-sm font-medium text-[var(--ink-primary)]">
                  Tidak ada transaksi
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Ubah filter tipe atau pilih bulan lain.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {dailyGroups.map((group) => (
                  <div
                    key={group.date}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                  >
                    <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                      <h2 className="text-xs font-bold text-[var(--ink-primary)]">
                        {formatDateHeaderId(group.date, todayWib)}
                      </h2>
                      <span className="text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                        {formatRupiah(group.expenseSubtotal)}
                      </span>
                    </div>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {group.items.map((tx) => (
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
                          onSelect={setEditingTx}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : tab === 'mingguan' ? (
          <section className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Pengeluaran Mingguan
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Ketuk batang untuk saring kategori
                  </p>
                </div>
                {selectedWeek !== null && (
                  <button
                    type="button"
                    onClick={() => setSelectedWeek(null)}
                    className="h-9 rounded-xl border border-[var(--border-strong)] px-3 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Semua minggu
                  </button>
                )}
              </div>

              <WeeklyBarChart
                data={weeklyBars}
                selectedWeek={selectedWeek}
                onSelectWeek={setSelectedWeek}
              />
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Rincian Kategori{' '}
                  {selectedWeek ? `(Minggu ${selectedWeek})` : '(Bulan Ini)'}
                </h2>
                <span className="text-sm font-bold tabular-nums text-[var(--ink-primary)]">
                  {formatRupiah(breakdownTotal)}
                </span>
              </div>

              {categoryBreakdown.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                  Belum ada pengeluaran pada periode ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {categoryBreakdown.map((row) => (
                    <div key={row.categoryId} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--ink-primary)]">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{row.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[var(--ink-secondary)]">
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {formatRupiah(row.amount)}
                          </strong>{' '}
                          ({row.percent}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${row.percent}%`, backgroundColor: row.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--status-info)]">
                <HandCoins className="h-4 w-4" aria-hidden="true" />
                <span>Uang Ditalangin (Belum Lunas)</span>
              </div>
              <p className="mt-1.5 text-3xl font-bold tabular-nums text-[var(--ink-primary)]">
                {formatRupiah(openTalanginTotal)}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Dicatat terpisah dan tidak memotong budget pribadi.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-bold text-[var(--ink-primary)]">
                Belum Lunas ({openTalangin.length})
              </h2>

              {openTalangin.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                  Semua talangin sudah lunas.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {openTalangin.map((tx) => {
                    const cat = tx.category_id ? catMap.get(tx.category_id) : undefined;
                    return (
                      <div
                        key={tx.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                      >
                        <button
                          type="button"
                          onClick={() => setEditingTx(tx)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                            {tx.description}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                            {cat?.name ?? 'Lainnya'} · {formatShortDateId(tx.tx_date)}
                          </p>
                        </button>

                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold tabular-nums text-[var(--status-info)]">
                            {formatRupiah(tx.amount)}
                          </span>
                          <button
                            type="button"
                            disabled={markingId === tx.id}
                            onClick={() => handleMarkReimbursed(tx)}
                            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[var(--status-safe)] px-3.5 text-xs font-semibold text-white disabled:opacity-55"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span>{markingId === tx.id ? 'Menyimpan...' : 'Tandai Lunas'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {settledTalanginMonth.length > 0 && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
                <h2 className="mb-2 text-sm font-bold text-[var(--ink-primary)]">
                  Lunas Bulan Ini ({settledTalanginMonth.length})
                </h2>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {settledTalanginMonth.map((tx) => (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      category={tx.category_id ? catMap.get(tx.category_id) : undefined}
                      onSelect={setEditingTx}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}

export default function RekapPage() {
  return (
    <Suspense fallback={null}>
      <RekapContent />
    </Suspense>
  );
}
