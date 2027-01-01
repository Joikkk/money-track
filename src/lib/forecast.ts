import { getDaysInMonth, getElapsedDaysInMonth, getTodayWib } from './date';
import type { Budget, Category, Transaction } from './types';

export type BudgetStatus = 'safe' | 'warning' | 'overbudget';

export interface CategoryBudgetMetrics {
  budgetId: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  isFixed: boolean;
  limit: number;
  actual: number;
  forecastEom: number;
  remaining: number;
  safeDailySpend: number | null; // null for fixed categories or past months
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
 * Computes Linear Run-Rate forecast & budget metrics per PRD v3.2 Section 5.
 * Only `type === 'expense'` counts toward budget actuals.
 * Fixed categories (`is_fixed = true`) are never multiplied by D/d.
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
  const budgetedCatIds = new Set(monthBudgets.map((b) => b.category_id));

  let totalLimit = 0;
  let budgetedActual = 0;
  let nonFixedLimit = 0;
  let nonFixedActual = 0;
  let fixedActual = 0;

  const categoryMetrics: CategoryBudgetMetrics[] = monthBudgets
    .map((b) => {
      const cat = catMap.get(b.category_id);
      const isFixed = cat?.is_fixed ?? false;
      const actual = expenseByCategory.get(b.category_id) ?? 0;

      let forecastEom = 0;
      if (actual === 0 || !isCurrentOrPast) {
        forecastEom = 0;
      } else if (isFixed || isPast) {
        forecastEom = actual;
      } else {
        forecastEom = Math.round((actual / elapsedDays) * totalDays);
      }

      const remaining = b.amount_limit - actual;
      const daysRemainingInclusive = totalDays - elapsedDays + 1;
      const safeDailySpend =
        isFixed || !isCurrentOrPast || isPast
          ? null
          : Math.max(0, Math.floor(remaining / Math.max(1, daysRemainingInclusive)));

      const status = evaluateBudgetStatus(actual, forecastEom, b.amount_limit, isFixed);
      const overageAmount = Math.max(0, forecastEom - b.amount_limit);

      totalLimit += b.amount_limit;
      budgetedActual += actual;
      if (isFixed) {
        fixedActual += actual;
      } else {
        nonFixedLimit += b.amount_limit;
        nonFixedActual += actual;
      }

      return {
        budgetId: b.id,
        categoryId: b.category_id,
        categoryName: cat?.name ?? 'Kategori',
        categoryColor: cat?.color ?? '#64748B',
        isFixed,
        limit: b.amount_limit,
        actual,
        forecastEom,
        remaining,
        safeDailySpend,
        percentActual: b.amount_limit > 0 ? Math.min(100, Math.round((actual / b.amount_limit) * 100)) : 0,
        percentForecast: b.amount_limit > 0 ? Math.round((forecastEom / b.amount_limit) * 100) : 0,
        status,
        overageAmount,
      };
    })
    .sort((a, b) => b.percentForecast - a.percentForecast || b.actual - a.actual);

  let unbudgetedActual = 0;
  for (const [catId, amount] of expenseByCategory.entries()) {
    if (!budgetedCatIds.has(catId)) {
      unbudgetedActual += amount;
    }
  }

  // Total forecast = round((Actual_non_fixed / d) * D) + Actual_fixed
  let totalForecastEom = 0;
  if (!isCurrentOrPast || budgetedActual === 0) {
    totalForecastEom = 0;
  } else if (isPast) {
    totalForecastEom = budgetedActual;
  } else {
    const projectedNonFixed =
      nonFixedActual > 0 ? Math.round((nonFixedActual / elapsedDays) * totalDays) : 0;
    totalForecastEom = projectedNonFixed + fixedActual;
  }

  const totalRemaining = totalLimit - budgetedActual;
  const daysRemainingInclusive = totalDays - elapsedDays + 1;
  // Safe Daily Spend total uses non-fixed limit & actual only per PRD 5.2
  const totalSafeDailySpend =
    nonFixedLimit > 0 && isCurrentOrPast && !isPast
      ? Math.max(0, Math.floor((nonFixedLimit - nonFixedActual) / Math.max(1, daysRemainingInclusive)))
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
 * for either Total (all budgeted categories) or a single categoryId.
 */
export function buildForecastChartSeries(
  transactions: Transaction[],
  budgets: Budget[],
  categories: Category[],
  periodMonth: string,
  selectedCategoryId: string | 'total',
  todayWib: string = getTodayWib()
): { points: ForecastChartPoint[]; limit: number; forecastEom: number } {
  const totalDays = getDaysInMonth(periodMonth);
  const elapsedDays = getElapsedDaysInMonth(periodMonth, todayWib);
  const monthPrefix = periodMonth.slice(0, 7);

  const summary = computeBudgetSummary(transactions, budgets, categories, periodMonth, todayWib);

  const monthBudgets = budgets.filter((b) => b.period_month === periodMonth);
  const budgetedCatIds = new Set(monthBudgets.map((b) => b.category_id));

  let limit = 0;
  let forecastEom = 0;
  if (selectedCategoryId === 'total') {
    limit = summary.total.totalLimit;
    forecastEom = summary.total.forecastEom;
  } else {
    const found = summary.categories.find((c) => c.categoryId === selectedCategoryId);
    limit = found?.limit ?? 0;
    forecastEom = found?.forecastEom ?? 0;
  }

  const dailySpend = new Array<number>(totalDays + 1).fill(0);
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.tx_date.startsWith(monthPrefix)) continue;
    if (selectedCategoryId === 'total') {
      if (!tx.category_id || !budgetedCatIds.has(tx.category_id)) continue;
    } else if (tx.category_id !== selectedCategoryId) {
      continue;
    }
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
        // Connect dashed line starting right at day = elapsedDays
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
