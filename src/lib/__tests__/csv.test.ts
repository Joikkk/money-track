import { describe, expect, it } from 'vitest';
import { buildCsvFilename, generateTransactionsCsv } from '../csv';
import type { Category, Transaction } from '../types';

const CATEGORIES: Category[] = [
  { id: 'c-food', user_id: 'u1', name: 'Makanan & Minuman', color: '#F97316', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-inc', user_id: 'u1', name: 'Pemasukan', color: '#22C55E', is_default: false, is_fixed: false, archived_at: null },
];

const TXS: Transaction[] = [
  {
    id: '1',
    user_id: 'u1',
    category_id: 'c-food',
    type: 'expense',
    amount: 50000,
    description: 'makan siang, es teh',
    raw_input: 'makan siang, es teh 50rb qris',
    payment_method: 'QRIS',
    tx_date: '2027-01-15',
    is_reimbursed: false,
    reimbursed_at: null,
    split_group_id: null,
    created_at: '2027-01-15T05:00:00Z',
  },
  {
    id: '2',
    user_id: 'u1',
    category_id: null,
    type: 'pindah_dana',
    amount: 100000,
    description: 'top up gopay',
    raw_input: 'top up gopay 100k',
    payment_method: null,
    tx_date: '2027-01-16',
    is_reimbursed: false,
    reimbursed_at: null,
    split_group_id: null,
    created_at: '2027-01-16T05:00:00Z',
  },
  {
    id: '3',
    user_id: 'u1',
    category_id: 'c-inc',
    type: 'income',
    amount: 5000000,
    description: 'gaji bulanan',
    raw_input: '+gaji bulanan 5jt transfer',
    payment_method: 'Transfer',
    tx_date: '2027-01-20',
    is_reimbursed: false,
    reimbursed_at: null,
    split_group_id: null,
    created_at: '2027-01-20T05:00:00Z',
  },
];

describe('generateTransactionsCsv', () => {
  it('outputs UTF-8 BOM, CRLF, RFC 4180 escaping, plain integer amounts, and accurate date filtering', () => {
    const csv = generateTransactionsCsv(TXS, CATEGORIES, '2027-01-15', '2027-01-16');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n').filter(Boolean);
    expect(lines).toEqual([
      'date,type,category,description,amount,payment_method',
      '2027-01-15,expense,Makanan & Minuman,"makan siang, es teh",50000,QRIS',
      '2027-01-16,pindah_dana,,top up gopay,100000,',
    ]);
  });

  it('builds filename matching PRD format', () => {
    expect(buildCsvFilename('2027-01-01', '2027-01-15')).toBe('money-tracker_2027-01-01_to_2027-01-15.csv');
  });
});
