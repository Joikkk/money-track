import { getDaysInMonth, getElapsedDaysInMonth, getTodayWib } from './date';
import type { Budget, Category, Transaction } from './types';

export type BudgetStatus = 'safe' | 'warning' | 'overbudget';

export interface CategoryBudgetMetrics {
  budgetId: string;
  name: string;
  categoryIds: string[];
  categoryNames: string[];
  categoryId: string; // primary categoryId for backward compat
  categoryName: string; // display alias (same as name)
  categoryColor: string;
  isFixed: boolean; // true only when ALL categories in the budget are fixed
  limit: number;
  actual: number;
  forecastEom: number;
  remaining: number;
  safeDailySpend: number | null; // null for all-fixed budgets or past months
  percentActual: number;
  percentForecast: number;
  status: BudgetStatus;
  overageAmount: number;
}

export interface TotalBudgetMetrics {
  totalLimit: number;
  budgetedActual: number;
  unbudgetedActual: number;
  totalExpense: number;
  totalIncome: number;
  netCashflow: number;
  forecastEom: number;
  remaining: number;
  safeDailySpend: number | null;
  status: BudgetStatus;
  overageAmount: number;
  isEarlyEstimate: boolean;
  elapsedDays: number;
  totalDays: number;
  hasBudgets: boolean;
}

export interface ForecastChartPoint {
  day: number;
  actual: number | null;
  forecast: number | null;
}

export function getBudgetCategoryIds(b: Budget): string[] {
  if (b.category_ids && b.category_ids.length > 0) {
    return Array.from(new Set(b.category_ids));
  }
  return b.category_id ? [b.category_id] : [];
}

export function resolveBudgetDisplayName(
  budget: Budget,
  catMap: Map<string, Category>
): string {
  const custom = budget.name?.trim();
  if (custom) return custom;
  const ids = getBudgetCategoryIds(budget);
  const names = ids
    .map((id) => catMap.get(id)?.name)
    .filter((n): n is string => Boolean(n));
  if (names.length === 0) return 'Budget';
  if (names.length <= 2) return names.join(' & ');
  return `${names[0]} & ${names.length - 1} lainnya`;
}

export function evaluateBudgetStatus(
  actual: number,
  forecastEom: number,
  limit: number,
  isFixed: boolean
): BudgetStatus {
  if (limit <= 0) return 'safe';
  if (isFixed) {
    return actual <= limit ? 'safe' : 'overbudget';
  }
  if (forecastEom > limit) return 'overbudget';
  if (forecastEom > limit * 0.85) return 'warning';
  return 'safe';
}

/**
 * Computes Linear Run-Rate forecast & budget metrics for single or multi-category custom budgets.
 * Only `type === 'expense'` counts toward budget actuals.
 * Fixed categories (`is_fixed = true`) are never multiplied by D/d.
 * Total budgeted actual & forecast deduplicate by category_id so overlapping budgets never double-count.
 */
export function computeBudgetSummary(
  transactions: Transaction[],
  budgets: Budget[],
  categories: Category[],
  periodMonth: string,
  todayWib: string = getTodayWib()
): {
  categories: CategoryBudgetMetrics[];
  total: TotalBudgetMetrics;
} {
  const totalDays = getDaysInMonth(periodMonth);
  const elapsedDays = getElapsedDaysInMonth(periodMonth, todayWib);
  const monthPrefix = periodMonth.slice(0, 7);
  const isCurrentOrPast = elapsedDays > 0;
  const isPast = elapsedDays >= totalDays;
  const isEarlyEstimate = isCurrentOrPast && !isPast && elapsedDays <= 3;

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const monthTxs = transactions.filter((t) => t.tx_date.startsWith(monthPrefix));

  // Only expense counts toward budget; income counts toward cashflow; talangin & pindah_dana excluded
  const expenseByCategory = new Map<string, number>();
  let totalExpense = 0;
  let totalIncome = 0;

  for (const tx of monthTxs) {
    if (tx.type === 'expense') {
      totalExpense += tx.amount;
      if (tx.category_id) {
        expenseByCategory.set(
          tx.category_id,
          (expenseByCategory.get(tx.category_id) ?? 0) + tx.amount
        );
      }
    } else if (tx.type === 'income') {
      totalIncome += tx.amount;
    }
  }

  const monthBudgets = budgets.filter((b) => b.period_month === periodMonth);
  const allBudgetedCatIds = new Set<string>();

  let totalLimit = 0;
  let nonFixedLimit = 0;

  const categoryMetrics: CategoryBudgetMetrics[] = monthBudgets
    .map((b) => {
      const catIds = getBudgetCategoryIds(b);
      catIds.forEach((cid) => allBudgetedCatIds.add(cid));

      const linkedCats = catIds
        .map((id) => catMap.get(id))
        .filter((c): c is Category => Boolean(c));
      const primaryCat = linkedCats[0];
      const allCatsFixed =
        linkedCats.length > 0 && linkedCats.every((c) => c.is_fixed);

      let actual = 0;
      let fixedPart = 0;
      let nonFixedPart = 0;

      for (const cid of catIds) {
        const amt = expenseByCategory.get(cid) ?? 0;
        actual += amt;
        if (catMap.get(cid)?.is_fixed) {
          fixedPart += amt;
        } else {
          nonFixedPart += amt;
        }
      }

      let forecastEom = 0;
      if (actual === 0 || !isCurrentOrPast) {
        forecastEom = 0;
      } else if (allCatsFixed || isPast) {
        forecastEom = actual;
      } else {
        const projectedNonFixed =
          nonFixedPart > 0 ? Math.round((nonFixedPart / elapsedDays) * totalDays) : 0;
        forecastEom = projectedNonFixed + fixedPart;
      }

      const remaining = b.amount_limit - actual;
      const daysRemainingInclusive = totalDays - elapsedDays + 1;
      const safeDailySpend =
        allCatsFixed || !isCurrentOrPast || isPast
          ? null
          : Math.max(0, Math.floor(remaining / Math.max(1, daysRemainingInclusive)));

      const status = evaluateBudgetStatus(actual, forecastEom, b.amount_limit, allCatsFixed);
      const overageAmount = Math.max(0, forecastEom - b.amount_limit);
      const displayName = resolveBudgetDisplayName(b, catMap);

      totalLimit += b.amount_limit;
      if (!allCatsFixed) {
        nonFixedLimit += b.amount_limit;
      }

      return {
        budgetId: b.id,
        name: displayName,
        categoryIds: catIds,
        categoryNames: linkedCats.map((c) => c.name),
        categoryId: catIds[0] ?? '',
        categoryName: displayName,
        categoryColor: primaryCat?.color ?? '#64748B',
        isFixed: allCatsFixed,
        limit: b.amount_limit,
        actual,
        forecastEom,
        remaining,
        safeDailySpend,
        percentActual:
          b.amount_limit > 0
            ? Math.min(100, Math.round((actual / b.amount_limit) * 100))
            : 0,
        percentForecast:
          b.amount_limit > 0 ? Math.round((forecastEom / b.amount_limit) * 100) : 0,
        status,
        overageAmount,
      };
    })
    .sort((a, b) => b.percentForecast - a.percentForecast || b.actual - a.actual);

  // Deduplicate actuals across categories so overlapping budgets never double-count total
  let budgetedActual = 0;
  let nonFixedActualUnique = 0;
  let fixedActualUnique = 0;
  let unbudgetedActual = 0;

  for (const [catId, amount] of expenseByCategory.entries()) {
    if (allBudgetedCatIds.has(catId)) {
      budgetedActual += amount;
      if (catMap.get(catId)?.is_fixed) {
        fixedActualUnique += amount;
      } else {
        nonFixedActualUnique += amount;
      }
    } else {
      unbudgetedActual += amount;
    }
  }

  let totalForecastEom = 0;
  if (!isCurrentOrPast || budgetedActual === 0) {
    totalForecastEom = 0;
  } else if (isPast) {
    totalForecastEom = budgetedActual;
  } else {
    const projectedNonFixed =
      nonFixedActualUnique > 0
        ? Math.round((nonFixedActualUnique / elapsedDays) * totalDays)
        : 0;
    totalForecastEom = projectedNonFixed + fixedActualUnique;
  }

  const totalRemaining = totalLimit - budgetedActual;
  const daysRemainingInclusive = totalDays - elapsedDays + 1;
  const totalSafeDailySpend =
    nonFixedLimit > 0 && isCurrentOrPast && !isPast
      ? Math.max(
          0,
          Math.floor((nonFixedLimit - nonFixedActualUnique) / Math.max(1, daysRemainingInclusive))
        )
      : null;

  const allFixed = categoryMetrics.length > 0 && categoryMetrics.every((c) => c.isFixed);
  const totalStatus = evaluateBudgetStatus(
    budgetedActual,
    totalForecastEom,
    totalLimit,
    allFixed
  );

  return {
    categories: categoryMetrics,
    total: {
      totalLimit,
      budgetedActual,
      unbudgetedActual,
      totalExpense,
      totalIncome,
      netCashflow: totalIncome - totalExpense,
      forecastEom: totalForecastEom,
      remaining: totalRemaining,
      safeDailySpend: totalSafeDailySpend,
      status: totalStatus,
      overageAmount: Math.max(0, totalForecastEom - totalLimit),
      isEarlyEstimate,
      elapsedDays,
      totalDays,
      hasBudgets: categoryMetrics.length > 0,
    },
  };
}

/**
 * Builds daily cumulative actual (days 1..d) + dashed linear forecast (days d..D) series
 * for either Total (all budgeted categories) or a specific budgetId (or legacy categoryId).
 */
export function buildForecastChartSeries(
  transactions: Transaction[],
  budgets: Budget[],
  categories: Category[],
  periodMonth: string,
  selectedScope: string | 'total',
  todayWib: string = getTodayWib()
): { points: ForecastChartPoint[]; limit: number; forecastEom: number } {
  const totalDays = getDaysInMonth(periodMonth);
  const elapsedDays = getElapsedDaysInMonth(periodMonth, todayWib);
  const monthPrefix = periodMonth.slice(0, 7);

  const summary = computeBudgetSummary(transactions, budgets, categories, periodMonth, todayWib);

  const monthBudgets = budgets.filter((b) => b.period_month === periodMonth);
  const allBudgetedCatIds = new Set<string>();
  for (const b of monthBudgets) {
    getBudgetCategoryIds(b).forEach((cid) => allBudgetedCatIds.add(cid));
  }

  let limit = 0;
  let forecastEom = 0;
  let targetCatIds = allBudgetedCatIds;

  if (selectedScope === 'total') {
    limit = summary.total.totalLimit;
    forecastEom = summary.total.forecastEom;
  } else {
    // Match by budgetId first, then fallback to categoryId for legacy callers
    const found =
      summary.categories.find((c) => c.budgetId === selectedScope) ??
      summary.categories.find((c) => c.categoryId === selectedScope);
    limit = found?.limit ?? 0;
    forecastEom = found?.forecastEom ?? 0;
    targetCatIds = new Set(found?.categoryIds ?? [selectedScope]);
  }

  const dailySpend = new Array<number>(totalDays + 1).fill(0);
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.tx_date.startsWith(monthPrefix)) continue;
    if (!tx.category_id || !targetCatIds.has(tx.category_id)) continue;
    const day = Number(tx.tx_date.slice(8, 10));
    if (day >= 1 && day <= totalDays) {
      dailySpend[day] += tx.amount;
    }
  }

  const points: ForecastChartPoint[] = [];
  let cumulative = 0;
  let actualAtElapsed = 0;

  for (let day = 1; day <= totalDays; day++) {
    if (day <= elapsedDays) {
      cumulative += dailySpend[day];
      if (day === elapsedDays) actualAtElapsed = cumulative;
      points.push({
        day,
        actual: cumulative,
        forecast: day === elapsedDays && elapsedDays < totalDays ? cumulative : null,
      });
    } else {
      const span = Math.max(1, totalDays - elapsedDays);
      const progress = (day - elapsedDays) / span;
      const projected = Math.round(actualAtElapsed + (forecastEom - actualAtElapsed) * progress);
      points.push({
        day,
        actual: null,
        forecast: elapsedDays > 0 ? projected : 0,
      });
    }
  }

  return { points, limit, forecastEom };
}
