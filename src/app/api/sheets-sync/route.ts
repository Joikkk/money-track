import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type SheetsSyncAction =
  | 'upsert_transaction'
  | 'delete_transaction'
  | 'upsert_budget'
  | 'delete_budget'
  | 'upsert_wallet'
  | 'delete_wallet'
  | 'full_sync';

interface IncomingTx {
  id: string;
  tx_date: string;
  type: string;
  category?: string;
  category_id?: string | null;
  wallet_id?: string | null;
  destination_wallet_id?: string | null;
  source_wallet?: string;
  destination_wallet?: string;
  description: string;
  amount: number;
  payment_method?: string | null;
  is_reimbursed?: boolean;
  raw_input?: string;
  created_at?: string;
}

interface IncomingBudget {
  id?: string;
  budget_id?: string;
  name?: string | null;
  period_month: string;
  categories?: string | string[];
  category_ids?: string[];
  category_id?: string | null;
  amount_limit: number;
}

interface IncomingWallet {
  id?: string;
  wallet_id?: string;
  name: string;
  type: string;
  balance: number;
  color?: string;
  archived_at?: string | null;
  updated_at?: string;
}

interface SyncRequestBody {
  action: SheetsSyncAction;
  id?: string;
  budget_id?: string;
  wallet_id?: string;
  transaction?: IncomingTx;
  transactions?: IncomingTx[];
  budget?: IncomingBudget;
  budgets?: IncomingBudget[];
  wallet?: IncomingWallet;
  wallets?: IncomingWallet[];
}

export async function POST(request: NextRequest) {
  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const webhookSecret = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET;

  // Verify user session even if webhook is unconfigured
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  if (!webhookUrl || !webhookSecret) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  let body: SyncRequestBody;
  try {
    body = (await request.json()) as SyncRequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const { action } = body;
  if (
    !action ||
    ![
      'upsert_transaction',
      'delete_transaction',
      'upsert_budget',
      'delete_budget',
      'upsert_wallet',
      'delete_wallet',
      'full_sync',
    ].includes(action)
  ) {
    return NextResponse.json({ ok: false, error: 'Invalid action' }, { status: 400 });
  }

  // Resolve category & wallet name maps under user's RLS session when needed
  const needsCategories =
    action === 'upsert_transaction' || action === 'upsert_budget' || action === 'full_sync';
  const needsWallets =
    action === 'upsert_transaction' ||
    action === 'delete_transaction' ||
    action === 'full_sync';

  const catNameById = new Map<string, string>();
  const walletNameById = new Map<string, string>();
  let activeWalletsSnapshot: IncomingWallet[] = [];

  if (needsCategories) {
    const { data: cats } = await supabase
      .from('categories')
      .select('id, name')
      .eq('user_id', user.id);
    for (const c of (cats ?? []) as Array<{ id: string; name: string }>) {
      catNameById.set(c.id, c.name);
    }
  }

  if (needsWallets) {
    const { data: walletRows, error: walletErr } = await supabase
      .from('wallets')
      .select('id, name, type, balance, color, archived_at, updated_at')
      .eq('user_id', user.id)
      .order('name', { ascending: true });
    if (!walletErr && walletRows) {
      for (const w of walletRows as IncomingWallet[]) {
        if (w.id) walletNameById.set(w.id, w.name);
      }
      activeWalletsSnapshot = (walletRows as IncomingWallet[]).filter((w) => !w.archived_at);
    }
  }

  const normalizeTx = (tx: IncomingTx) => ({
    id: tx.id,
    tx_date: String(tx.tx_date || '').slice(0, 10),
    type: tx.type,
    category:
      tx.type === 'pindah_dana'
        ? ''
        : tx.category ?? (tx.category_id ? catNameById.get(tx.category_id) ?? '' : ''),
    description: tx.description,
    amount: Math.round(Number(tx.amount) || 0),
    payment_method: tx.payment_method ?? '',
    is_reimbursed: Boolean(tx.is_reimbursed),
    raw_input: tx.raw_input ?? '',
    created_at: tx.created_at ?? '',
    source_wallet:
      tx.source_wallet ?? (tx.wallet_id ? walletNameById.get(tx.wallet_id) ?? '' : ''),
    destination_wallet:
      tx.type === 'pindah_dana'
        ? tx.destination_wallet ??
          (tx.destination_wallet_id ? walletNameById.get(tx.destination_wallet_id) ?? '' : '')
        : '',
  });

  const normalizeBudget = (b: IncomingBudget) => {
    const catIds =
      b.category_ids && b.category_ids.length > 0
        ? b.category_ids
        : b.category_id
          ? [b.category_id]
          : [];
    const catNames =
      typeof b.categories === 'string'
        ? b.categories
        : Array.isArray(b.categories)
          ? b.categories.join(', ')
          : catIds
              .map((cid) => catNameById.get(cid))
              .filter((n): n is string => Boolean(n))
              .join(', ');

    return {
      budget_id: b.budget_id || b.id || '',
      name: (b.name ?? '').trim() || catNames || 'Budget',
      period_month: String(b.period_month || '').slice(0, 10),
      categories: catNames,
      amount_limit: Math.round(Number(b.amount_limit) || 0),
    };
  };

  const normalizeWallet = (w: IncomingWallet) => ({
    wallet_id: w.wallet_id || w.id || '',
    name: String(w.name || '').trim(),
    type: String(w.type || 'bank'),
    balance: Math.round(Number(w.balance) || 0),
    color: String(w.color || '#0F172A'),
    updated_at: w.updated_at || new Date().toISOString(),
  });

  let outbound: Record<string, unknown>;

  if (action === 'upsert_transaction') {
    const list = body.transactions
      ? body.transactions
      : body.transaction
        ? [body.transaction]
        : [];
    outbound = {
      secret: webhookSecret,
      action,
      transactions: list.map(normalizeTx),
      wallets: activeWalletsSnapshot.map(normalizeWallet),
    };
  } else if (action === 'delete_transaction') {
    outbound = {
      secret: webhookSecret,
      action,
      id: body.id,
      wallets: activeWalletsSnapshot.map(normalizeWallet),
    };
  } else if (action === 'upsert_budget') {
    const list = body.budgets ? body.budgets : body.budget ? [body.budget] : [];
    outbound = {
      secret: webhookSecret,
      action,
      budgets: list.map(normalizeBudget),
    };
  } else if (action === 'delete_budget') {
    outbound = {
      secret: webhookSecret,
      action,
      budget_id: body.budget_id || body.id,
    };
  } else if (action === 'upsert_wallet') {
    const list = body.wallets ? body.wallets : body.wallet ? [body.wallet] : [];
    outbound = {
      secret: webhookSecret,
      action,
      wallets: list.map(normalizeWallet),
    };
  } else if (action === 'delete_wallet') {
    outbound = {
      secret: webhookSecret,
      action,
      wallet_id: body.wallet_id || body.id,
    };
  } else {
    // full_sync: pull all user transactions, budgets, and active wallets from Supabase
    const [txRes, budgetRes] = await Promise.all([
      supabase
        .from('transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('tx_date', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('budgets')
        .select('*, budget_categories(category_id)')
        .eq('user_id', user.id)
        .order('period_month', { ascending: true }),
    ]);

    const txs = ((txRes.data ?? []) as IncomingTx[]).map(normalizeTx);
    const budgets = ((budgetRes.data ?? []) as Array<Record<string, unknown>>).map((b) => {
      const embedded = b.budget_categories as Array<{ category_id: string }> | undefined;
      const catIds =
        Array.isArray(embedded) && embedded.length > 0
          ? embedded.map((r) => r.category_id)
          : b.category_id
            ? [String(b.category_id)]
            : [];
      return normalizeBudget({
        budget_id: String(b.id),
        name: (b.name as string | null) ?? null,
        period_month: String(b.period_month),
        category_ids: catIds,
        amount_limit: Number(b.amount_limit),
      });
    });

    outbound = {
      secret: webhookSecret,
      action: 'full_sync',
      transactions: txs,
      budgets,
      wallets: activeWalletsSnapshot.map(normalizeWallet),
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(outbound),
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({ ok: false, status: res.status }, { status: 200 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    // Never fail loudly to caller; Sheets sync is best-effort
    console.warn('Google Sheets sync failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, error: 'Webhook unreachable' }, { status: 200 });
  }
}
