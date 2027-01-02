export type TransactionType = 'expense' | 'income' | 'talangin' | 'pindah_dana';

export type PaymentMethod = 'QRIS' | 'Cash' | 'Transfer' | 'E-Wallet' | 'Kartu';

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'QRIS',
  'Cash',
  'Transfer',
  'E-Wallet',
  'Kartu',
] as const;

export const TRANSACTION_TYPES: readonly TransactionType[] = [
  'expense',
  'income',
  'talangin',
  'pindah_dana',
] as const;

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  expense: 'Pengeluaran',
  income: 'Pemasukan',
  talangin: 'Talangin',
  pindah_dana: 'Pindah Dana',
};

export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  is_default: boolean;
  is_fixed: boolean;
  archived_at: string | null;
  created_at?: string;
}

export interface CategoryKeyword {
  id: string;
  user_id: string;
  category_id: string;
  keyword: string;
  priority: number;
  created_at?: string;
}

export interface Budget {
  id: string;
  user_id: string;
  category_id: string | null;
  category_ids?: string[];
  name?: string | null;
  period_month: string; // YYYY-MM-01
  amount_limit: number;
  rollover: boolean;
  created_at?: string;
}

export type WalletType = 'bank' | 'e-wallet' | 'cash';

export const WALLET_TYPES: readonly WalletType[] = [
  'bank',
  'e-wallet',
  'cash',
] as const;

export const WALLET_TYPE_LABELS: Record<WalletType, string> = {
  bank: 'Bank',
  'e-wallet': 'E-Wallet',
  cash: 'Cash',
};

export interface Wallet {
  id: string;
  user_id: string;
  name: string;
  type: WalletType;
  balance: number;
  color: string;
  sort_order?: number;
  archived_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  category_id: string | null;
  wallet_id?: string | null;
  destination_wallet_id?: string | null;
  type: TransactionType;
  amount: number;
  description: string;
  raw_input: string;
  payment_method: PaymentMethod | null;
  tx_date: string; // YYYY-MM-DD
  is_reimbursed: boolean;
  reimbursed_at: string | null;
  split_group_id: string | null;
  created_at: string;
}

export interface ParsedItem {
  tempId: string;
  type: TransactionType;
  amount: number | null;
  description: string;
  rawInput: string;
  paymentMethod: PaymentMethod | null;
  walletId: string | null;
  walletName: string | null;
  destinationWalletId: string | null;
  destinationWalletName: string | null;
  txDate: string; // YYYY-MM-DD
  categoryId: string | null;
  categoryName: string | null;
  isCategoryUnknown: boolean;
  matchedKeyword: string | null;
  splitGroupId: string | null;
  validationError: string | null;
}

export interface ParseResult {
  items: ParsedItem[];
  canAutoSave: boolean;
}
