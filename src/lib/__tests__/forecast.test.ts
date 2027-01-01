import { describe, expect, it } from 'vitest';
import { buildForecastChartSeries, computeBudgetSummary } from '../forecast';
import type { Budget, Category, Transaction } from '../types';

const CATEGORIES: Category[] = [
  { id: 'c-food', user_id: 'u1', name: 'Makanan & Minuman', color: '#F97316', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-bill', user_id: 'u1', name: 'Tagihan & Rutin', color: '#EAB308', is_default: false, is_fixed: true, archived_at: null },
  { id: 'c-shop', user_id: 'u1', name: 'Shopping', color: '#EC4899', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-inc', user_id: 'u1', name: 'Pemasukan', color: '#22C55E', is_default: false, is_fixed: false, archived_at: null },
];

const BUDGETS: Budget[] = [
  { id: 'b1', user_id: 'u1', category_id: 'c-food', period_month: '2027-04-01', amount_limit: 1000000, rollover: false },
  { id: 'b2', user_id: 'u1', category_id: 'c-bill', period_month: '2027-04-01', amount_limit: 2000000, rollover: false },
];

function makeTx(partial: Partial<Transaction>): Transaction {
  return {
    id: partial.id ?? 'tx-1',
    user_id: 'u1',
    category_id: partial.category_id ?? 'c-food',
    type: partial.type ?? 'expense',
    amount: partial.amount ?? 100000,
    description: partial.description ?? 'test',
    raw_input: partial.raw_input ?? 'test',
    payment_method: partial.payment_method ?? null,
    tx_date: partial.tx_date ?? '2027-04-05',
    is_reimbursed: partial.is_reimbursed ?? false,
    reimbursed_at: null,
    split_group_id: null,
    created_at: '2027-04-05T05:00:00Z',
  };
}

describe('computeBudgetSummary', () => {
  it('matches PRD Section 5.2 worked example (fixed not multiplied, non-fixed projected)', () => {
    // April has 30 days. Day 5: kos Rp2.000.000 (fixed) + makan Rp100.000 (non-fixed)
    // Forecast total = (100.000 / 5 * 30) + 2.000.000 = 2.600.000
    const txs: Transaction[] = [
      makeTx({ id: 't1', category_id: 'c-bill', amount: 2000000, tx_date: '2027-04-01' }),
      makeTx({ id: 't2', category_id: 'c-food', amount: 100000, tx_date: '2027-04-05' }),
      // Non-expense transactions must NOT affect budget actuals
      makeTx({ id: 't3', type: 'talangin', category_id: 'c-food', amount: 500000, tx_date: '2027-04-05' }),
      makeTx({ id: 't4', type: 'income', category_id: 'c-inc', amount: 5000000, tx_date: '2027-04-01' }),
      makeTx({ id: 't5', type: 'pindah_dana', category_id: null, amount: 300000, tx_date: '2027-04-02' }),
      // Unbudgeted expense tracked separately
      makeTx({ id: 't6', type: 'expense', category_id: 'c-shop', amount: 150000, tx_date: '2027-04-03' }),
    ];

    const summary = computeBudgetSummary(txs, BUDGETS, CATEGORIES, '2027-04-01', '2027-04-05');

    expect(summary.total.totalLimit).toBe(3000000);
    expect(summary.total.budgetedActual).toBe(2100000);
    expect(summary.total.unbudgetedActual).toBe(150000);
    expect(summary.total.totalExpense).toBe(2250000);
    expect(summary.total.totalIncome).toBe(5000000);
    expect(summary.total.forecastEom).toBe(2600000);
    expect(summary.total.isEarlyEstimate).toBe(false);

    const food = summary.categories.find((c) => c.categoryId === 'c-food')!;
    expect(food.forecastEom).toBe(600000);
    expect(food.status).toBe('safe');
    // Remaining 900.000 / (30 - 5 + 1 = 26) = floor(34615.38) = 34615
    expect(food.safeDailySpend).toBe(34615);

    const bill = summary.categories.find((c) => c.categoryId === 'c-bill')!;
    expect(bill.forecastEom).toBe(2000000);
    expect(bill.status).toBe('safe'); // 100% of fixed limit is still safe (green), no warning
    expect(bill.safeDailySpend).toBeNull();
  });

  it('shows early estimate badge only on days 1..3', () => {
    const s2 = computeBudgetSummary([], BUDGETS, CATEGORIES, '2027-04-01', '2027-04-02');
    expect(s2.total.isEarlyEstimate).toBe(true);

    const s3 = computeBudgetSummary([], BUDGETS, CATEGORIES, '2027-04-01', '2027-04-03');
    expect(s3.total.isEarlyEstimate).toBe(true);

    const s4 = computeBudgetSummary([], BUDGETS, CATEGORIES, '2027-04-01', '2027-04-04');
    expect(s4.total.isEarlyEstimate).toBe(false);
  });

  it('sets forecast = actual for past months', () => {
    const txs = [makeTx({ category_id: 'c-food', amount: 450000, tx_date: '2027-04-10' })];
    const summary = computeBudgetSummary(txs, BUDGETS, CATEGORIES, '2027-04-01', '2027-05-10');
    expect(summary.total.forecastEom).toBe(450000);
    expect(summary.total.isEarlyEstimate).toBe(false);
  });

  it('builds cumulative actual and dashed forecast chart series', () => {
    const txs = [
      makeTx({ id: 'a', category_id: 'c-food', amount: 100000, tx_date: '2027-04-02' }),
      makeTx({ id: 'b', category_id: 'c-food', amount: 200000, tx_date: '2027-04-05' }),
    ];
    const series = buildForecastChartSeries(txs, BUDGETS, CATEGORIES, '2027-04-01', 'c-food', '2027-04-05');
    expect(series.points).toHaveLength(30);
    expect(series.points[0].actual).toBe(0);
    expect(series.points[1].actual).toBe(100000);
    expect(series.points[4].actual).toBe(300000);
    expect(series.points[4].forecast).toBe(300000);
    expect(series.points[29].actual).toBeNull();
    expect(series.points[29].forecast).toBe(1800000);
  });

  it('aggregates multiple categories under a custom budget name and prevents double-counting overlaps in total', () => {
    const customBudgets: Budget[] = [
      {
        id: 'b-life',
        user_id: 'u1',
        name: 'Lifestyle & Belanja',
        category_id: 'c-food',
        category_ids: ['c-food', 'c-shop'],
        period_month: '2027-04-01',
        amount_limit: 1500000,
        rollover: false,
      },
      {
        id: 'b-dup',
        user_id: 'u1',
        name: 'Belanja Khusus',
        category_id: 'c-shop',
        category_ids: ['c-shop'],
        period_month: '2027-04-01',
        amount_limit: 500000,
        rollover: false,
      },
    ];
    const txs: Transaction[] = [
      makeTx({ id: 't1', category_id: 'c-food', amount: 100000, tx_date: '2027-04-05' }),
      makeTx({ id: 't2', category_id: 'c-shop', amount: 200000, tx_date: '2027-04-05' }),
    ];

    const summary = computeBudgetSummary(txs, customBudgets, CATEGORIES, '2027-04-01', '2027-04-05');
    const life = summary.categories.find((c) => c.budgetId === 'b-life')!;
    expect(life.name).toBe('Lifestyle & Belanja');
    expect(life.actual).toBe(300000);
    expect(life.forecastEom).toBe(1800000);
    expect(life.status).toBe('overbudget');

    // Total limit = sum of budgets (2.000.000); budgetedActual deduplicates c-shop (300.000, NOT 500.000)
    expect(summary.total.totalLimit).toBe(2000000);
    expect(summary.total.budgetedActual).toBe(300000);

    const chart = buildForecastChartSeries(txs, customBudgets, CATEGORIES, '2027-04-01', 'b-life', '2027-04-05');
    expect(chart.limit).toBe(1500000);
    expect(chart.points[4].actual).toBe(300000);
    expect(chart.points[29].forecast).toBe(1800000);
  });

  it('does not multiply forecast when all categories in a multi-category budget are fixed', () => {
    const cats: Category[] = [
      ...CATEGORIES,
      { id: 'c-util', user_id: 'u1', name: 'Utilitas', color: '#6366F1', is_default: false, is_fixed: true, archived_at: null },
    ];
    const fixedBudgets: Budget[] = [
      {
        id: 'b-fixed',
        user_id: 'u1',
        name: 'Kos & Utilitas',
        category_id: 'c-bill',
        category_ids: ['c-bill', 'c-util'],
        period_month: '2027-04-01',
        amount_limit: 2000000,
        rollover: false,
      },
    ];
    const txs: Transaction[] = [
      makeTx({ id: 'f1', category_id: 'c-bill', amount: 1400000, tx_date: '2027-04-01' }),
      makeTx({ id: 'f2', category_id: 'c-util', amount: 100000, tx_date: '2027-04-02' }),
    ];

    const summary = computeBudgetSummary(txs, fixedBudgets, cats, '2027-04-01', '2027-04-05');
    const b = summary.categories[0];
    expect(b.isFixed).toBe(true);
    expect(b.actual).toBe(1500000);
    expect(b.forecastEom).toBe(1500000);
    expect(b.safeDailySpend).toBeNull();
    expect(b.status).toBe('safe');
  });
});
