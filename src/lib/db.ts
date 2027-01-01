import { getMonthEndDate, isFutureMonth } from './date';
import { DEFAULT_CATEGORIES_SEED, FALLBACK_CATEGORY_NAME } from './default-seed';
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

export function isFallbackCategoryName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower === 'tanpa kategori' || lower === 'lainnya';
}

export function isSystemProtectedCategory(cat: Pick<Category, 'name'>): boolean {
  const lower = cat.name.trim().toLowerCase();
  return lower === 'tanpa kategori' || lower === 'lainnya' || lower === 'pemasukan';
}

export function getFallbackCategory(categories: Category[]): Category | null {
  const active = categories.filter((c) => !c.archived_at);
  return (
    active.find((c) => c.name.toLowerCase() === 'tanpa kategori') ??
    active.find((c) => c.name.toLowerCase() === 'lainnya') ??
    active.find((c) => c.is_default) ??
    active[0] ??
    null
  );
}

export async function resolveAuthenticatedUserId(existingUserId?: string): Promise<string> {
  if (existingUserId) return existingUserId;
  const supabase = createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new Error('Sesi tidak aktif. Silakan masuk kembali.');
  }
  return user.id;
}

/**
 * Idempotently seeds the 12 default categories + Tanpa Kategori fallback + keywords.
 * Runs via SQL RPC first, with a direct RLS-safe client fallback if the RPC is absent or incomplete.
 */
export async function ensureDefaultSeedForUser(userId: string): Promise<void> {
  const supabase = createClient();

  // Check current category & keyword counts
  const [{ count: catCount }, { count: kwCount }] = await Promise.all([
    supabase
      .from('categories')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('archived_at', null),
    supabase
      .from('category_keywords')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
  ]);

  const { data: fallbackRow } = await supabase
    .from('categories')
    .select('id')
    .eq('user_id', userId)
    .ilike('name', FALLBACK_CATEGORY_NAME)
    .is('archived_at', null)
    .maybeSingle();

  const needsSeed = !catCount || catCount === 0 || !kwCount || kwCount === 0 || !fallbackRow;
  if (!needsSeed) return;

  // 1. Try SQL RPC first (fast single round-trip when migration 0002 is applied)
  const { error: rpcError } = await supabase.rpc('seed_default_categories');

  // Verify whether RPC populated both categories and keywords (and Tanpa Kategori)
  const [{ count: postCatCount }, { count: postKwCount }, { data: postFallback }] =
    await Promise.all([
      supabase
        .from('categories')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('archived_at', null),
      supabase
        .from('category_keywords')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId),
      supabase
        .from('categories')
        .select('id')
        .eq('user_id', userId)
        .ilike('name', FALLBACK_CATEGORY_NAME)
        .is('archived_at', null)
        .maybeSingle(),
    ]);

  if (!rpcError && (postCatCount ?? 0) >= DEFAULT_CATEGORIES_SEED.length && (postKwCount ?? 0) > 0 && postFallback) {
    return;
  }

  // 2. Client-side idempotent upsert fallback (works under RLS even before 0002 SQL is run)
  const catPayloads = DEFAULT_CATEGORIES_SEED.map((c) => ({
    user_id: userId,
    name: c.name,
    color: c.color,
    is_default: c.is_default,
    is_fixed: c.is_fixed,
    archived_at: null,
  }));

  const { data: upsertedCats, error: catErr } = await supabase
    .from('categories')
    .upsert(catPayloads, { onConflict: 'user_id,name' })
    .select('id, name');

  if (catErr) {
    throw new Error(`Gagal membuat kategori default: ${catErr.message}`);
  }
  if (!upsertedCats || upsertedCats.length === 0) {
    throw new Error('Gagal membuat kategori default (tidak ada baris tersimpan).');
  }

  const idByName = new Map(
    upsertedCats.map((c) => [(c.name as string).toLowerCase(), c.id as string])
  );

  const kwPayloads: Array<{
    user_id: string;
    category_id: string;
    keyword: string;
    priority: number;
  }> = [];

  for (const cat of DEFAULT_CATEGORIES_SEED) {
    const cid = idByName.get(cat.name.toLowerCase());
    if (!cid) continue;
    for (const kw of cat.keywords) {
      kwPayloads.push({
        user_id: userId,
        category_id: cid,
        keyword: kw.keyword.trim().toLowerCase(),
        priority: kw.priority,
      });
    }
  }

  if (kwPayloads.length > 0) {
    const { error: kwErr } = await supabase
      .from('category_keywords')
      .upsert(kwPayloads, { onConflict: 'user_id,keyword', ignoreDuplicates: true });
    if (kwErr) {
      throw new Error(`Gagal membuat kata kunci default: ${kwErr.message}`);
    }
  }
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

  await ensureDefaultSeedForUser(user.id);

  // Auto-copy previous month budgets once per month (never block workspace load if RPC fails)
  if (!isFutureMonth(periodMonth)) {
    const { error: budgetRpcErr } = await supabase.rpc('ensure_month_budgets', {
      p_period_month: periodMonth,
    });
    if (budgetRpcErr) {
      // Non-fatal: continue loading workspace data
      console.warn('ensure_month_budgets skipped:', budgetRpcErr.message);
    }
  }

  const startDate = periodMonth;
  const endDate = getMonthEndDate(periodMonth);

  const [catRes, kwRes, budgetRes, txRes, talanginRes] = await Promise.all([
    supabase
      .from('categories')
      .select('*')
      .eq('user_id', user.id)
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

  const categories = ((catRes.data ?? []) as Category[]).sort((a, b) => {
    const aFallback = isFallbackCategoryName(a.name) ? 1 : 0;
    const bFallback = isFallbackCategoryName(b.name) ? 1 : 0;
    if (aFallback !== bFallback) return aFallback - bFallback;
    return a.name.localeCompare(b.name);
  });

  const rawBudgets = (budgetRes.data ?? []) as Array<Record<string, unknown>>;
  const budgetIds = rawBudgets.map((b) => String(b.id));
  const linksByBudget = new Map<string, string[]>();

  if (budgetIds.length > 0) {
    const { data: bcRows, error: bcErr } = await supabase
      .from('budget_categories')
      .select('budget_id, category_id')
      .in('budget_id', budgetIds);

    if (!bcErr && bcRows) {
      for (const row of bcRows as Array<{ budget_id: string; category_id: string }>) {
        const list = linksByBudget.get(row.budget_id) ?? [];
        list.push(row.category_id);
        linksByBudget.set(row.budget_id, list);
      }
    }
  }

  return {
    userId: user.id,
    email: user.email ?? '',
    categories,
    keywords: (kwRes.data ?? []) as CategoryKeyword[],
    budgets: rawBudgets.map((b) => {
      const id = String(b.id);
      const legacyCatId = (b.category_id as string | null) ?? null;
      const linked = linksByBudget.get(id);
      return {
        id,
        user_id: String(b.user_id),
        category_id: legacyCatId,
        category_ids: linked && linked.length > 0 ? linked : legacyCatId ? [legacyCatId] : [],
        name: (b.name as string | null) ?? null,
        period_month: String(b.period_month),
        amount_limit: Number(b.amount_limit),
        rollover: Boolean(b.rollover),
        created_at: b.created_at as string | undefined,
      };
    }) as Budget[],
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
  rows: NewTransactionInput[],
  fallbackCategoryId?: string | null
): Promise<Transaction[]> {
  const resolvedUid = await resolveAuthenticatedUserId(userId);
  const supabase = createClient();

  // Guarantee non-pindah_dana rows always have a valid category_id
  let safeFallbackId = fallbackCategoryId ?? null;
  const needsFallback = rows.some((r) => r.type !== 'pindah_dana' && !r.category_id);
  if (needsFallback && !safeFallbackId) {
    await ensureDefaultSeedForUser(resolvedUid);
    const { data: cats } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', resolvedUid)
      .is('archived_at', null);
    safeFallbackId = getFallbackCategory((cats ?? []) as Category[])?.id ?? null;
  }

  const payload = rows.map((r) => {
    const categoryId =
      r.type === 'pindah_dana' ? null : r.category_id || safeFallbackId;
    if (r.type !== 'pindah_dana' && !categoryId) {
      throw new Error('Kategori belum tersedia. Muat ulang halaman lalu coba lagi.');
    }
    return {
      user_id: resolvedUid,
      type: r.type,
      amount: Math.round(r.amount),
      description: r.description.trim(),
      raw_input: r.raw_input.trim(),
      category_id: categoryId,
      payment_method: r.type === 'pindah_dana' ? null : r.payment_method,
      tx_date: r.tx_date,
      is_reimbursed: r.type === 'talangin' ? Boolean(r.is_reimbursed) : false,
      reimbursed_at:
        r.type === 'talangin' && r.is_reimbursed ? new Date().toISOString() : null,
      split_group_id: r.split_group_id ?? null,
    };
  });

  const { data, error } = await supabase.from('transactions').insert(payload).select('*');
  if (error) throw new Error(error.message);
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

  if (error) throw new Error(error.message);
  return { ...data, amount: Number(data.amount) } as Transaction;
}

export async function deleteTransaction(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('transactions').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function markTalanginReimbursed(
  id: string,
  reimbursed: boolean
): Promise<Transaction> {
  return updateTransaction(id, { is_reimbursed: reimbursed });
}

export async function saveBudget(params: {
  userId?: string;
  existingId?: string;
  name: string;
  categoryIds: string[];
  periodMonth: string;
  amountLimit: number;
}): Promise<Budget> {
  const resolvedUid = await resolveAuthenticatedUserId(params.userId);
  const uniqueCatIds = Array.from(new Set(params.categoryIds.filter(Boolean)));
  if (uniqueCatIds.length === 0) {
    throw new Error('Pilih minimal satu kategori.');
  }
  const cleanName = params.name.trim();
  const limit = Math.round(params.amountLimit);
  if (!limit || limit <= 0) {
    throw new Error('Nominal batas harus lebih dari Rp0.');
  }

  const supabase = createClient();
  let savedRow: Record<string, unknown>;

  if (params.existingId) {
    const { data, error } = await supabase
      .from('budgets')
      .update({
        name: cleanName || null,
        category_id: uniqueCatIds[0],
        amount_limit: limit,
      })
      .eq('id', params.existingId)
      .select('*')
      .single();
    if (error) {
      throw new Error(
        error.message.includes('name')
          ? 'Kolom nama budget belum ada. Jalankan migrasi 0004_custom_multi_category_budgets.sql di Supabase.'
          : error.message
      );
    }
    savedRow = data as Record<string, unknown>;
  } else {
    const { data, error } = await supabase
      .from('budgets')
      .insert({
        user_id: resolvedUid,
        name: cleanName || null,
        category_id: uniqueCatIds[0],
        period_month: params.periodMonth,
        amount_limit: limit,
        rollover: false,
      })
      .select('*')
      .single();
    if (error) {
      throw new Error(
        error.message.includes('name')
          ? 'Kolom nama budget belum ada. Jalankan migrasi 0004_custom_multi_category_budgets.sql di Supabase.'
          : error.message
      );
    }
    savedRow = data as Record<string, unknown>;
  }

  const budgetId = String(savedRow.id);

  // Sync budget_categories join table (delete removed, insert current)
  const { error: delErr } = await supabase
    .from('budget_categories')
    .delete()
    .eq('budget_id', budgetId);
  if (delErr) {
    throw new Error(
      delErr.message.includes('budget_categories')
        ? 'Tabel budget_categories belum ada. Jalankan migrasi 0004_custom_multi_category_budgets.sql di Supabase.'
        : delErr.message
    );
  }

  const { error: insErr } = await supabase.from('budget_categories').insert(
    uniqueCatIds.map((category_id) => ({
      budget_id: budgetId,
      category_id,
    }))
  );
  if (insErr) {
    throw new Error(insErr.message);
  }

  return {
    id: budgetId,
    user_id: String(savedRow.user_id),
    category_id: uniqueCatIds[0],
    category_ids: uniqueCatIds,
    name: (savedRow.name as string | null) ?? null,
    period_month: String(savedRow.period_month),
    amount_limit: Number(savedRow.amount_limit),
    rollover: Boolean(savedRow.rollover),
    created_at: savedRow.created_at as string | undefined,
  };
}

export async function deleteBudget(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('budgets').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function upsertCategoryKeyword(
  userId: string,
  categoryId: string,
  keyword: string,
  priority = 0
): Promise<void> {
  const clean = keyword.trim().toLowerCase();
  if (!clean) return;
  const resolvedUid = await resolveAuthenticatedUserId(userId);
  const supabase = createClient();
  const { error } = await supabase.from('category_keywords').upsert(
    {
      user_id: resolvedUid,
      category_id: categoryId,
      keyword: clean,
      priority,
    },
    { onConflict: 'user_id,keyword' }
  );
  if (error) throw new Error(error.message);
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
  if (error) throw new Error(error.message);
}

export async function deleteCategoryKeyword(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('category_keywords').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function saveCategory(params: {
  userId?: string;
  existingId?: string;
  name: string;
  color: string;
  isFixed: boolean;
  initialKeywords?: string[];
  existingCategories: Category[];
}): Promise<Category> {
  const resolvedUid = await resolveAuthenticatedUserId(params.userId);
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
    if (error) throw new Error(error.message);
    saved = data as Category;
  } else {
    // Reactivate if an archived category has the same name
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
      if (error) throw new Error(error.message);
      saved = data as Category;
    } else {
      const { data, error } = await supabase
        .from('categories')
        .insert({
          user_id: resolvedUid,
          name: trimmedName,
          color: params.color,
          is_default: false,
          is_fixed: params.isFixed,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      saved = data as Category;
    }
  }

  if (params.initialKeywords && params.initialKeywords.length > 0) {
    for (const kw of params.initialKeywords) {
      await upsertCategoryKeyword(resolvedUid, saved.id, kw, 0);
    }
  }

  return saved;
}

export async function removeCategoryRpc(categoryId: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('remove_category', {
    p_category_id: categoryId,
  });
  if (error) throw new Error(error.message);
}
