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
  Wallet,
  WalletType,
} from './types';

export interface WorkspacePayload {
  userId: string;
  email: string;
  categories: Category[];
  keywords: CategoryKeyword[];
  budgets: Budget[];
  wallets: Wallet[];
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

function getMonthInitKey(userId: string, periodMonth: string): string {
  return `mt:budget-init:${userId}:${periodMonth}`;
}

function readLocalFlag(key: string): boolean {
  try {
    return typeof window !== 'undefined' && localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeLocalFlag(key: string): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(key, '1');
  } catch {
    // ignore storage errors
  }
}

function mapBudgetRow(b: Record<string, unknown>): Budget {
  const legacyCatId = (b.category_id as string | null) ?? null;
  const embedded = b.budget_categories as Array<{ category_id: string }> | undefined;
  const linked = Array.isArray(embedded)
    ? embedded.map((r) => r.category_id).filter(Boolean)
    : [];
  return {
    id: String(b.id),
    user_id: String(b.user_id),
    category_id: legacyCatId,
    category_ids: linked.length > 0 ? linked : legacyCatId ? [legacyCatId] : [],
    name: (b.name as string | null) ?? null,
    period_month: String(b.period_month),
    amount_limit: Number(b.amount_limit),
    rollover: Boolean(b.rollover),
    created_at: b.created_at as string | undefined,
  };
}

function sortCategories(raw: Category[]): Category[] {
  return [...raw].sort((a, b) => {
    const aFallback = isFallbackCategoryName(a.name) ? 1 : 0;
    const bFallback = isFallbackCategoryName(b.name) ? 1 : 0;
    if (aFallback !== bFallback) return aFallback - bFallback;
    return a.name.localeCompare(b.name);
  });
}

export async function fetchWorkspaceData(periodMonth: string): Promise<WorkspacePayload> {
  const supabase = createClient();

  // Prefer local session read (middleware already validated JWT; RLS verifies every query)
  const { data: sessionData } = await supabase.auth.getSession();
  let user = sessionData.session?.user ?? null;
  if (!user) {
    const {
      data: { user: fetchedUser },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !fetchedUser) {
      throw new Error('Sesi tidak aktif. Silakan masuk kembali.');
    }
    user = fetchedUser;
  }

  const startDate = periodMonth;
  const endDate = getMonthEndDate(periodMonth);

  // Fire all 6 primary queries in parallel immediately (embedding budget_categories)
  const fetchBudgets = () =>
    supabase
      .from('budgets')
      .select('*, budget_categories(category_id)')
      .eq('user_id', user.id)
      .eq('period_month', periodMonth);

  const [catResInitial, kwResInitial, budgetResInitial, txRes, talanginRes, walletRes] =
    await Promise.all([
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
      fetchBudgets(),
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
      supabase
        .from('wallets')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true }),
    ]);

  let catData = catResInitial.data;
  let kwData = kwResInitial.data;
  let budgetRows = (budgetResInitial.data ?? []) as Array<Record<string, unknown>>;

  if (catResInitial.error) throw catResInitial.error;
  if (kwResInitial.error) throw kwResInitial.error;
  if (txRes.error) throw txRes.error;
  if (talanginRes.error) throw talanginRes.error;

  // Backward-compatible fallback if migration 0006 (wallets) is not yet applied
  const rawWallets: Wallet[] = walletRes.error
    ? []
    : ((walletRes.data ?? []) as Array<Record<string, unknown>>).map((w) => ({
        id: String(w.id),
        user_id: String(w.user_id),
        name: String(w.name),
        type: w.type as WalletType,
        balance: Number(w.balance ?? 0),
        color: String(w.color ?? '#0F172A'),
        sort_order: typeof w.sort_order === 'number' ? w.sort_order : undefined,
        archived_at: (w.archived_at as string | null) ?? null,
        created_at: w.created_at as string | undefined,
        updated_at: w.updated_at as string | undefined,
      }));
  const wallets = sortWallets(rawWallets, user.id);

  // Backward-compatible fallback if migration 0004 (budget_categories) is not yet applied
  if (budgetResInitial.error) {
    const legacyBudgetRes = await supabase
      .from('budgets')
      .select('*')
      .eq('user_id', user.id)
      .eq('period_month', periodMonth);
    if (legacyBudgetRes.error) throw legacyBudgetRes.error;
    budgetRows = (legacyBudgetRes.data ?? []) as Array<Record<string, unknown>>;
  }

  // Only run default seed when account is actually missing categories, keywords, or fallback
  const activeCats = ((catData ?? []) as Category[]).filter((c) => !c.archived_at);
  const hasFallback = activeCats.some(
    (c) => c.name.trim().toLowerCase() === FALLBACK_CATEGORY_NAME.toLowerCase()
  );
  if (activeCats.length === 0 || (kwData ?? []).length === 0 || !hasFallback) {
    await ensureDefaultSeedForUser(user.id);
    const [refetchedCats, refetchedKws] = await Promise.all([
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
    ]);
    if (refetchedCats.error) throw refetchedCats.error;
    if (refetchedKws.error) throw refetchedKws.error;
    catData = refetchedCats.data;
    kwData = refetchedKws.data;
  }

  // Auto-copy previous month budgets once per (user, month)
  if (!isFutureMonth(periodMonth)) {
    const initKey = getMonthInitKey(user.id, periodMonth);
    if (!readLocalFlag(initKey)) {
      if (budgetRows.length === 0) {
        const { error: budgetRpcErr } = await supabase.rpc('ensure_month_budgets', {
          p_period_month: periodMonth,
        });
        if (!budgetRpcErr) {
          writeLocalFlag(initKey);
          const refreshed = await fetchBudgets();
          if (!refreshed.error && refreshed.data) {
            budgetRows = refreshed.data as Array<Record<string, unknown>>;
          }
        }
      } else {
        writeLocalFlag(initKey);
        void supabase
          .rpc('ensure_month_budgets', { p_period_month: periodMonth })
          .then(({ error }) => {
            if (error) console.warn('ensure_month_budgets skipped:', error.message);
          });
      }
    }
  }

  return {
    userId: user.id,
    email: user.email ?? '',
    categories: sortCategories((catData ?? []) as Category[]),
    keywords: (kwData ?? []) as CategoryKeyword[],
    budgets: budgetRows.map(mapBudgetRow),
    wallets,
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
  wallet_id?: string | null;
  destination_wallet_id?: string | null;
  payment_method: PaymentMethod | null;
  tx_date: string;
  is_reimbursed?: boolean;
  split_group_id?: string | null;
}

function triggerSheetsSync(payload: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    void fetch('/api/sheets-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-blocking best-effort sync
  }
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
    const row: Record<string, unknown> = {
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
    if (r.wallet_id) row.wallet_id = r.wallet_id;
    if (r.type === 'pindah_dana' && r.destination_wallet_id) {
      row.destination_wallet_id = r.destination_wallet_id;
    }
    return row;
  });

  const { data, error } = await supabase.from('transactions').insert(payload).select('*');
  if (error) throw new Error(error.message);
  const inserted = (data ?? []).map((t) => ({ ...t, amount: Number(t.amount) })) as Transaction[];
  if (inserted.length > 0) {
    triggerSheetsSync({ action: 'upsert_transaction', transactions: inserted });
  }
  return inserted;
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
  } else {
    if (nextType !== undefined) {
      updateBody.destination_wallet_id = null;
    }
    if (patch.is_reimbursed !== undefined) {
      updateBody.reimbursed_at = patch.is_reimbursed ? new Date().toISOString() : null;
    }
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
  const updated = { ...data, amount: Number(data.amount) } as Transaction;
  triggerSheetsSync({ action: 'upsert_transaction', transaction: updated });
  return updated;
}

export async function deleteTransaction(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('transactions').delete().eq('id', id);
  if (error) throw new Error(error.message);
  triggerSheetsSync({ action: 'delete_transaction', id });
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

  const savedBudget: Budget = {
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
  triggerSheetsSync({ action: 'upsert_budget', budget: savedBudget });
  return savedBudget;
}

export async function deleteBudget(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('budgets').delete().eq('id', id);
  if (error) throw new Error(error.message);
  triggerSheetsSync({ action: 'delete_budget', budget_id: id });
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

export async function saveWallet(params: {
  userId?: string;
  existingId?: string;
  name: string;
  type: WalletType;
  balance: number;
  color: string;
  existingWallets: Wallet[];
}): Promise<Wallet> {
  const resolvedUid = await resolveAuthenticatedUserId(params.userId);
  const supabase = createClient();
  const trimmedName = params.name.trim();
  if (!trimmedName) throw new Error('Nama dompet wajib diisi.');
  const roundedBalance = Math.round(params.balance);

  let savedRow: Record<string, unknown>;

  if (params.existingId) {
    const { data, error } = await supabase
      .from('wallets')
      .update({
        name: trimmedName,
        type: params.type,
        balance: roundedBalance,
        color: params.color,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.existingId)
      .select('*')
      .single();
    if (error) {
      throw new Error(
        error.message.includes('wallets')
          ? 'Tabel wallets belum ada. Jalankan migrasi 0006_wallets_and_balance_sync.sql di Supabase.'
          : error.message
      );
    }
    savedRow = data as Record<string, unknown>;
  } else {
    const archivedMatch = params.existingWallets.find(
      (w) => w.archived_at && w.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (archivedMatch) {
      const { data, error } = await supabase
        .from('wallets')
        .update({
          name: trimmedName,
          type: params.type,
          balance: roundedBalance,
          color: params.color,
          archived_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', archivedMatch.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      savedRow = data as Record<string, unknown>;
    } else {
      const { data, error } = await supabase
        .from('wallets')
        .insert({
          user_id: resolvedUid,
          name: trimmedName,
          type: params.type,
          balance: roundedBalance,
          color: params.color,
        })
        .select('*')
        .single();
      if (error) {
        throw new Error(
          error.message.includes('wallets')
            ? 'Tabel wallets belum ada. Jalankan migrasi 0006_wallets_and_balance_sync.sql di Supabase.'
            : error.message
        );
      }
      savedRow = data as Record<string, unknown>;
    }
  }

  const wallet: Wallet = {
    id: String(savedRow.id),
    user_id: String(savedRow.user_id),
    name: String(savedRow.name),
    type: savedRow.type as WalletType,
    balance: Number(savedRow.balance ?? 0),
    color: String(savedRow.color ?? '#0F172A'),
    archived_at: (savedRow.archived_at as string | null) ?? null,
    created_at: savedRow.created_at as string | undefined,
    updated_at: savedRow.updated_at as string | undefined,
  };

  triggerSheetsSync({ action: 'upsert_wallet', wallet });
  return wallet;
}

export async function archiveOrDeleteWallet(walletId: string): Promise<'deleted' | 'archived'> {
  const supabase = createClient();
  const { count } = await supabase
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .or(`wallet_id.eq.${walletId},destination_wallet_id.eq.${walletId}`);

  if (count && count > 0) {
    const { error } = await supabase
      .from('wallets')
      .update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', walletId);
    if (error) throw new Error(error.message);
    triggerSheetsSync({ action: 'delete_wallet', wallet_id: walletId });
    return 'archived';
  }

  const { error } = await supabase.from('wallets').delete().eq('id', walletId);
  if (error) throw new Error(error.message);
  triggerSheetsSync({ action: 'delete_wallet', wallet_id: walletId });
  return 'deleted';
}

function getWalletOrderKey(userId: string): string {
  return `mt:wallet-order:${userId}`;
}

export function readLocalWalletOrder(userId: string): string[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(getWalletOrderKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function writeLocalWalletOrder(userId: string, orderedIds: string[]): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(getWalletOrderKey(userId), JSON.stringify(orderedIds));
    }
  } catch {
    // ignore storage errors
  }
}

export function sortWallets(wallets: Wallet[], userId?: string): Wallet[] {
  const localOrder = userId ? readLocalWalletOrder(userId) : [];
  const hasServerSort = wallets.some(
    (w) => typeof w.sort_order === 'number' && w.sort_order !== 0
  );

  return [...wallets].sort((a, b) => {
    if (hasServerSort) {
      const ao = a.sort_order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.sort_order ?? Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
    }
    if (localOrder.length > 0) {
      const ai = localOrder.indexOf(a.id);
      const bi = localOrder.indexOf(b.id);
      if (ai !== -1 || bi !== -1) {
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        if (ai !== bi) return ai - bi;
      }
    }
    return a.name.localeCompare(b.name);
  });
}

export async function persistWalletOrder(
  userId: string | undefined,
  orderedIds: string[]
): Promise<{ syncedToServer: boolean }> {
  const resolvedUid = await resolveAuthenticatedUserId(userId);
  writeLocalWalletOrder(resolvedUid, orderedIds);

  try {
    const supabase = createClient();
    const results = await Promise.all(
      orderedIds.map((id, idx) =>
        supabase
          .from('wallets')
          .update({ sort_order: idx, updated_at: new Date().toISOString() })
          .eq('id', id)
          .eq('user_id', resolvedUid)
      )
    );
    const hasError = results.some((r) => Boolean(r.error));
    return { syncedToServer: !hasError };
  } catch {
    return { syncedToServer: false };
  }
}
