import type { BudgetStatus } from '@/lib/forecast';
import { formatRupiah } from '@/lib/format';

export function BudgetStatusBadge({
  status,
  overageAmount,
}: {
  status: BudgetStatus;
  overageAmount?: number;
}) {
  if (status === 'overbudget') {
    return (
      <span className="inline-flex items-center rounded-md bg-[var(--status-danger-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--status-danger)] tabular-nums">
        {overageAmount && overageAmount > 0
          ? `Overbudget +${formatRupiah(overageAmount)}`
          : 'Overbudget'}
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center rounded-md bg-[var(--status-warning-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--status-warning)]">
        Waspada
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-[var(--status-safe-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--status-safe)]">
      Aman
    </span>
  );
}

export function getStatusBarColor(status: BudgetStatus): string {
  if (status === 'overbudget') return 'bg-[var(--status-danger)]';
  if (status === 'warning') return 'bg-[var(--status-warning)]';
  return 'bg-[var(--status-safe)]';
}
