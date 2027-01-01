'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthId, getMonthPeriod, shiftMonth } from '@/lib/date';
import { useWorkspace } from './WorkspaceProvider';

export function MonthSwitcher() {
  const { periodMonth, setPeriodMonth, todayWib } = useWorkspace();
  const currentMonth = getMonthPeriod(todayWib);
  const canGoNext = periodMonth < currentMonth;

  return (
    <div className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
      <button
        type="button"
        onClick={() => setPeriodMonth(shiftMonth(periodMonth, -1))}
        aria-label="Bulan sebelumnya"
        className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="min-w-28 px-2 text-center text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
        {formatMonthId(periodMonth)}
      </span>
      <button
        type="button"
        disabled={!canGoNext}
        onClick={() => setPeriodMonth(shiftMonth(periodMonth, 1))}
        aria-label="Bulan berikutnya"
        className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-35"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
