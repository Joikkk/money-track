import { getMonthEndDate, isFutureMonth } from './date';
import { createClient } from './supabase/client';
import type {
  Budget,
  Category,
  CategoryKeyword,
  PaymentMethod,
  Transaction,
  TransactionType,
} from './types';

export interface WorkspacePayload {
  userId: string;
  email: string;
  categories: Category[];
  keywords: CategoryKeyword[];
  budgets: Budget[];
  transactions: Transaction[];
  openTalangin: Transaction[];
}

export async function fetchWorkspaceData(periodMonth: string): Promise<WorkspacePayload> {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Sesi tidak aktif. Silakan masuk kembali.');
  }

  // Ensure default categories exist on first login
  const { count: catCount } = await supabase
    .from('categories')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id);

  if (!catCount || catCount === 0) {
    await supabase.rpc('seed_default_categories');
  }

  // Auto-copy previous month budgets once per month (skipped for future months)
  if (!isFutureMonth(periodMonth)) {
    await supabase.rpc('ensure_month_budgets', { p_period_month: periodMonth });
  }

  const startDate = periodMonth;
  const endDate = getMonthEndDate(periodMonth);

  const [catRes, kwRes, budgetRes, txRes, talanginRes] = await Promise.all([
    supabase
      .from('categories')
      .select('*')
      .eq('user_id', user.id)
      .order('is_default', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('category_keywords')
      .select('*')
      .eq('user_id', user.id)
      .order('priority', { ascending: false }),
    supabase
      .from('budgets')
      .select('*')
      .eq('user_id', user.id)
      .eq('period_month', periodMonth),
    supabase
      .from('transactions')
      .select('*')
      .eq('user_id', user.id)
      .gte('tx_date', startDate)
      .lte('tx_date', endDate)
      .order('tx_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('transactions')
      .select('*')
      .eq('user_id', user.id)
      .eq('type', 'talangin')
      .eq('is_reimbursed', false)
      .order('tx_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  if (catRes.error) throw catRes.error;
  if (kwRes.error) throw kwRes.error;
  if (budgetRes.error) throw budgetRes.error;
  if (txRes.error) throw txRes.error;
  if (talanginRes.error) throw talanginRes.error;

  return {
    userId: user.id,
    email: user.email ?? '',
    categories: (catRes.data ?? []) as Category[],
    keywords: (kwRes.data ?? []) as CategoryKeyword[],
    budgets: (budgetRes.data ?? []).map((b) => ({
      ...b,
      amount_limit: Number(b.amount_limit),
    })) as Budget[],
    transactions: (txRes.data ?? []).map((t) => ({
      ...t,
      amount: Number(t.amount),
    })) as Transaction[],
    openTalangin: (talanginRes.data ?? []).map((t) => ({
      ...t,
      amount: Number(t.amount),
    })) as Transaction[],
  };
}

export async function fetchTransactionsByRange(
  startDate: string,
  endDate: string
): Promise<Transaction[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .gte('tx_date', startDate)
    .lte('tx_date', endDate)
    .order('tx_date', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((t) => ({ ...t, amount: Number(t.amount) })) as Transaction[];
}

export interface NewTransactionInput {
  type: TransactionType;
  amount: number;
  description: string;
  raw_input: string;
  category_id: string | null;
  payment_method: PaymentMethod | null;
  tx_date: string;
  is_reimbursed?: boolean;
  split_group_id?: string | null;
}

export async function insertTransactions(
  userId: string,
  rows: NewTransactionInput[]
): Promise<Transaction[]> {
  const supabase = createClient();
  const payload = rows.map((r) => ({
    user_id: userId,
    type: r.type,
    amount: Math.round(r.amount),
    description: r.description.trim(),
    raw_input: r.raw_input.trim(),
    category_id: r.type === 'pindah_dana' ? null : r.category_id,
    payment_method: r.type === 'pindah_dana' ? null : r.payment_method,
    tx_date: r.tx_date,
    is_reimbursed: r.type === 'talangin' ? Boolean(r.is_reimbursed) : false,
    reimbursed_at:
      r.type === 'talangin' && r.is_reimbursed ? new Date().toISOString() : null,
    split_group_id: r.split_group_id ?? null,
  }));

  const { data, error } = await supabase.from('transactions').insert(payload).select('*');
  if (error) throw error;
  return (data ?? []).map((t) => ({ ...t, amount: Number(t.amount) })) as Transaction[];
}

export async function updateTransaction(
  id: string,
  patch: Partial<NewTransactionInput> & { is_reimbursed?: boolean }
): Promise<Transaction> {
  const supabase = createClient();
  const nextType = patch.type;
  const updateBody: Record<string, unknown> = { ...patch };

  if (nextType === 'pindah_dana') {
    updateBody.category_id = null;
    updateBody.payment_method = null;
    updateBody.is_reimbursed = false;
    updateBody.reimbursed_at = null;
  } else if (patch.is_reimbursed !== undefined) {
    updateBody.reimbursed_at = patch.is_reimbursed ? new Date().toISOString() : null;
  }

  if (typeof patch.amount === 'number') {
    updateBody.amount = Math.round(patch.amount);
  }

  const { data, error } = await supabase
    .from('transactions')
    .update(updateBody)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as Transaction;
}

export async function deleteTransaction(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('transactions').delete().eq('id', id);
  if (error) throw error;
}

export async function markTalanginReimbursed(
  id: string,
  reimbursed: boolean
): Promise<Transaction> {
  return updateTransaction(id, { is_reimbursed: reimbursed });
}

export async function upsertBudget(
  userId: string,
  categoryId: string,
  periodMonth: string,
  amountLimit: number
): Promise<Budget> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('budgets')
    .upsert(
      {
        user_id: userId,
        category_id: categoryId,
        period_month: periodMonth,
        amount_limit: Math.round(amountLimit),
        rollover: false,
      },
      { onConflict: 'user_id,period_month,category_id' }
    )
    .select('*')
    .single();

  if (error) throw error;
  return { ...data, amount_limit: Number(data.amount_limit) } as Budget;
}

export async function deleteBudget(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('budgets').delete().eq('id', id);
  if (error) throw error;
}

export async function upsertCategoryKeyword(
  userId: string,
  categoryId: string,
  keyword: string,
  priority = 0
): Promise<void> {
  const clean = keyword.trim().toLowerCase();
  if (!clean) return;
  const supabase = createClient();
  const { error } = await supabase.from('category_keywords').upsert(
    {
      user_id: userId,
      category_id: categoryId,
      keyword: clean,
      priority,
    },
    { onConflict: 'user_id,keyword' }
  );
  if (error) throw error;
}

export async function updateCategoryKeyword(
  id: string,
  patch: { keyword?: string; priority?: number; category_id?: string }
): Promise<void> {
  const supabase = createClient();
  const body: Record<string, unknown> = {};
  if (patch.keyword !== undefined) body.keyword = patch.keyword.trim().toLowerCase();
  if (patch.priority !== undefined) body.priority = Math.round(patch.priority);
  if (patch.category_id !== undefined) body.category_id = patch.category_id;
  const { error } = await supabase.from('category_keywords').update(body).eq('id', id);
  if (error) throw error;
}

export async function deleteCategoryKeyword(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('category_keywords').delete().eq('id', id);
  if (error) throw error;
}

export async function saveCategory(params: {
  userId: string;
  existingId?: string;
  name: string;
  color: string;
  isFixed: boolean;
  initialKeywords?: string[];
  existingCategories: Category[];
}): Promise<Category> {
  const supabase = createClient();
  const trimmedName = params.name.trim();
  if (!trimmedName) throw new Error('Nama kategori wajib diisi.');

  let saved: Category;

  if (params.existingId) {
    const { data, error } = await supabase
      .from('categories')
      .update({
        name: trimmedName,
        color: params.color,
        is_fixed: params.isFixed,
      })
      .eq('id', params.existingId)
      .select('*')
      .single();
    if (error) throw error;
    saved = data as Category;
  } else {
    // Reactivate if an archived category has the same name (PRD Section 8)
    const archivedMatch = params.existingCategories.find(
      (c) => c.archived_at && c.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (archivedMatch) {
      const { data, error } = await supabase
        .from('categories')
        .update({
          name: trimmedName,
          color: params.color,
          is_fixed: params.isFixed,
          archived_at: null,
        })
        .eq('id', archivedMatch.id)
        .select('*')
        .single();
      if (error) throw error;
      saved = data as Category;
    } else {
      const { data, error } = await supabase
        .from('categories')
        .insert({
          user_id: params.userId,
          name: trimmedName,
          color: params.color,
          is_default: false,
          is_fixed: params.isFixed,
        })
        .select('*')
        .single();
      if (error) throw error;
      saved = data as Category;
    }
  }

  // Upsert initial keywords (transfers conflicting keywords if user already confirmed)
  if (params.initialKeywords && params.initialKeywords.length > 0) {
    for (const kw of params.initialKeywords) {
      await upsertCategoryKeyword(params.userId, saved.id, kw, 0);
    }
  }

  return saved;
}

export async function removeCategoryRpc(categoryId: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('remove_category', {
    p_category_id: categoryId,
  });
  if (error) throw error;
}
