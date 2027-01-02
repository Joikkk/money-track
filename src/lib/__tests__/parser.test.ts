import { describe, expect, it } from 'vitest';
import { parseChatInput, parseAmountToken, splitMultiItems } from '../parser';
import type { Category, CategoryKeyword } from '../types';

const TODAY = '2027-01-15';

const CATEGORIES: Category[] = [
  { id: 'c-food', user_id: 'u1', name: 'Makanan & Minuman', color: '#F97316', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-shop', user_id: 'u1', name: 'Shopping', color: '#EC4899', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-sport', user_id: 'u1', name: 'Olahraga', color: '#0EA5E9', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-trans', user_id: 'u1', name: 'Transportasi', color: '#14B8A6', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-ent', user_id: 'u1', name: 'Hospitality & Hiburan', color: '#6366F1', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-bill', user_id: 'u1', name: 'Tagihan & Rutin', color: '#EAB308', is_default: false, is_fixed: true, archived_at: null },
  { id: 'c-inc', user_id: 'u1', name: 'Pemasukan', color: '#22C55E', is_default: false, is_fixed: false, archived_at: null },
  { id: 'c-other', user_id: 'u1', name: 'Lainnya', color: '#64748B', is_default: true, is_fixed: false, archived_at: null },
];

const KEYWORDS: CategoryKeyword[] = [
  { id: 'k1', user_id: 'u1', category_id: 'c-food', keyword: 'makan', priority: 0 },
  { id: 'k2', user_id: 'u1', category_id: 'c-food', keyword: 'makan siang', priority: 0 },
  { id: 'k3', user_id: 'u1', category_id: 'c-food', keyword: 'kopi', priority: 0 },
  { id: 'k4', user_id: 'u1', category_id: 'c-shop', keyword: 'baju', priority: 0 },
  { id: 'k5', user_id: 'u1', category_id: 'c-shop', keyword: 'sepatu', priority: 0 },
  { id: 'k6', user_id: 'u1', category_id: 'c-sport', keyword: 'baju olahraga', priority: 10 },
  { id: 'k7', user_id: 'u1', category_id: 'c-sport', keyword: 'sepatu lari', priority: 10 },
  { id: 'k8', user_id: 'u1', category_id: 'c-trans', keyword: 'parkir', priority: 0 },
  { id: 'k9', user_id: 'u1', category_id: 'c-ent', keyword: 'game', priority: 0 },
  { id: 'k10', user_id: 'u1', category_id: 'c-bill', keyword: 'pulsa', priority: 0 },
  { id: 'k11', user_id: 'u1', category_id: 'c-inc', keyword: 'gaji', priority: 0 },
  { id: 'k12', user_id: 'u1', category_id: 'c-inc', keyword: 'refund', priority: 0 },
];

describe('parseAmountToken', () => {
  it('normalizes Rupiah formats accurately', () => {
    expect(parseAmountToken('50000')).toBe(50000);
    expect(parseAmountToken('50.000')).toBe(50000);
    expect(parseAmountToken('50,000')).toBe(50000);
    expect(parseAmountToken('50', 'k')).toBe(50000);
    expect(parseAmountToken('50', 'rb')).toBe(50000);
    expect(parseAmountToken('50', 'ribu')).toBe(50000);
    expect(parseAmountToken('1.5', 'jt')).toBe(1500000);
    expect(parseAmountToken('1,5', 'jt')).toBe(1500000);
    expect(parseAmountToken('1.5', 'juta')).toBe(1500000);
    expect(parseAmountToken('25.5', 'k')).toBe(25500);
    expect(parseAmountToken('25,5', 'rb')).toBe(25500);
    expect(parseAmountToken('1', 'm')).toBe(1000000000);
    expect(parseAmountToken('1,5', 'm')).toBe(1500000000);
  });
});

describe('splitMultiItems', () => {
  it('splits commas and newlines without breaking 50,000 or 1,5jt', () => {
    expect(splitMultiItems('kopi 25k, parkir 5k')).toEqual(['kopi 25k', 'parkir 5k']);
    expect(splitMultiItems('makan 50,000, parkir 5,000')).toEqual(['makan 50,000', 'parkir 5,000']);
    expect(splitMultiItems('sewa 1,5jt\nkopi 25k')).toEqual(['sewa 1,5jt', 'kopi 25k']);
  });
});

describe('parseChatInput', () => {
  it('auto-saves recognized expense with QRIS payment method', () => {
    const res = parseChatInput('kopi 25k qris', CATEGORIES, KEYWORDS, TODAY);
    expect(res.canAutoSave).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      type: 'expense',
      amount: 25000,
      description: 'kopi',
      paymentMethod: 'QRIS',
      categoryId: 'c-food',
      txDate: TODAY,
      isCategoryUnknown: false,
    });
  });

  it('handles Rp prefix and dot/comma thousand separators', () => {
    const res = parseChatInput('makan siang Rp50.000 bca', CATEGORIES, KEYWORDS, TODAY);
    expect(res.canAutoSave).toBe(true);
    expect(res.items[0]).toMatchObject({
      amount: 50000,
      description: 'makan siang',
      paymentMethod: 'Transfer',
      categoryId: 'c-food',
    });
  });

  it('propagates leading relative date to multi-item message', () => {
    const res = parseChatInput('kemarin kopi 25k, parkir 5k cash', CATEGORIES, KEYWORDS, TODAY);
    expect(res.canAutoSave).toBe(true);
    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toMatchObject({ txDate: '2027-01-14', amount: 25000, categoryId: 'c-food' });
    expect(res.items[1]).toMatchObject({ txDate: '2027-01-14', amount: 5000, categoryId: 'c-trans', paymentMethod: 'Cash' });
  });

  it('supports kemarin lusa, N hari lalu, and explicit DD/MM', () => {
    const r1 = parseChatInput('kemarin lusa kopi 20k', CATEGORIES, KEYWORDS, TODAY);
    expect(r1.items[0].txDate).toBe('2027-01-13');

    const r2 = parseChatInput('3 hari lalu kopi 20k', CATEGORIES, KEYWORDS, TODAY);
    expect(r2.items[0].txDate).toBe('2027-01-12');

    const r3 = parseChatInput('05/01 kopi 20k', CATEGORIES, KEYWORDS, TODAY);
    expect(r3.items[0].txDate).toBe('2027-01-05');
  });

  it('parses income with + prefix and leading income keywords', () => {
    const res = parseChatInput('+gaji 5jt transfer', CATEGORIES, KEYWORDS, TODAY);
    expect(res.canAutoSave).toBe(true);
    expect(res.items[0]).toMatchObject({
      type: 'income',
      amount: 5000000,
      categoryId: 'c-inc',
      paymentMethod: 'Transfer',
    });

    const res2 = parseChatInput('+200k refund', CATEGORIES, KEYWORDS, TODAY);
    expect(res2.canAutoSave).toBe(true);
    expect(res2.items[0]).toMatchObject({
      type: 'income',
      amount: 200000,
      categoryId: 'c-inc',
    });
  });

  it('splits talangin into 2 rows with shared splitGroupId', () => {
    const res = parseChatInput('makan 100k talangin 50k qris', CATEGORIES, KEYWORDS, TODAY);
    expect(res.canAutoSave).toBe(true);
    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toMatchObject({
      type: 'expense',
      amount: 50000,
      description: 'makan',
      paymentMethod: 'QRIS',
      categoryId: 'c-food',
    });
    expect(res.items[1]).toMatchObject({
      type: 'talangin',
      amount: 50000,
      description: 'makan (talangin)',
      paymentMethod: 'QRIS',
      categoryId: 'c-food',
    });
    expect(res.items[0].splitGroupId).toBeTruthy();
    expect(res.items[0].splitGroupId).toBe(res.items[1].splitGroupId);
  });

  it('handles full talangin and rejects talangin > total', () => {
    const full = parseChatInput('talangin kopi budi 25k', CATEGORIES, KEYWORDS, TODAY);
    expect(full.canAutoSave).toBe(true);
    expect(full.items).toHaveLength(1);
    expect(full.items[0]).toMatchObject({ type: 'talangin', amount: 25000 });

    const invalid = parseChatInput('makan 50k talangin 80k', CATEGORIES, KEYWORDS, TODAY);
    expect(invalid.canAutoSave).toBe(false);
    expect(invalid.items[0].validationError).toBeTruthy();
  });

  it('detects pindah_dana for e-wallet top up and cash withdrawal, not game/pulsa top up', () => {
    const topupGopay = parseChatInput('top up gopay 100k', CATEGORIES, KEYWORDS, TODAY);
    expect(topupGopay.canAutoSave).toBe(true);
    expect(topupGopay.items[0]).toMatchObject({
      type: 'pindah_dana',
      amount: 100000,
      categoryId: null,
      paymentMethod: null,
      description: 'top up gopay',
    });

    const tarikTunai = parseChatInput('tarik tunai 500k', CATEGORIES, KEYWORDS, TODAY);
    expect(tarikTunai.canAutoSave).toBe(true);
    expect(tarikTunai.items[0]).toMatchObject({
      type: 'pindah_dana',
      amount: 500000,
      categoryId: null,
      paymentMethod: null,
    });

    const topupGame = parseChatInput('top up game 50k', CATEGORIES, KEYWORDS, TODAY);
    expect(topupGame.items[0].type).toBe('expense');
    expect(topupGame.items[0].categoryId).toBe('c-ent');

    const topupPulsa = parseChatInput('top up pulsa 50k', CATEGORIES, KEYWORDS, TODAY);
    expect(topupPulsa.items[0].type).toBe('expense');
    expect(topupPulsa.items[0].categoryId).toBe('c-bill');
  });

  it('resolves keyword conflict by longest phrase then highest priority', () => {
    const res = parseChatInput('beli baju olahraga 250k', CATEGORIES, KEYWORDS, TODAY);
    expect(res.canAutoSave).toBe(true);
    expect(res.items[0].categoryId).toBe('c-sport');
  });

  it('forces Preview Card when category is unknown or amount is missing', () => {
    const unknown = parseChatInput('beli barang xyz 75k', CATEGORIES, KEYWORDS, TODAY);
    expect(unknown.canAutoSave).toBe(false);
    expect(unknown.items[0].isCategoryUnknown).toBe(true);
    expect(unknown.items[0].categoryId).toBe('c-other');

    const noAmount = parseChatInput('makan siang', CATEGORIES, KEYWORDS, TODAY);
    expect(noAmount.canAutoSave).toBe(false);
    expect(noAmount.items[0].amount).toBeNull();
    expect(noAmount.items[0].validationError).toBeTruthy();
  });

  it('detects source and destination wallets alongside payment methods', () => {
    const WALLETS = [
      { id: 'w-bca', user_id: 'u1', name: 'BCA', type: 'bank' as const, balance: 1000000, color: '#0060AF', archived_at: null },
      { id: 'w-krom', user_id: 'u1', name: 'Krom Bank', type: 'bank' as const, balance: 500000, color: '#6D28D9', archived_at: null },
      { id: 'w-gopay', user_id: 'u1', name: 'GoPay', type: 'e-wallet' as const, balance: 200000, color: '#00AA13', archived_at: null },
      { id: 'w-cash', user_id: 'u1', name: 'Cash', type: 'cash' as const, balance: 150000, color: '#10B981', archived_at: null },
    ];

    const qrisBca = parseChatInput('makan 50rb qris bca', CATEGORIES, KEYWORDS, TODAY, WALLETS);
    expect(qrisBca.canAutoSave).toBe(true);
    expect(qrisBca.items[0]).toMatchObject({
      amount: 50000,
      paymentMethod: 'QRIS',
      walletId: 'w-bca',
      walletName: 'BCA',
      description: 'makan',
    });

    const qrisKrom = parseChatInput('kopi 20rb qris krom', CATEGORIES, KEYWORDS, TODAY, WALLETS);
    expect(qrisKrom.canAutoSave).toBe(true);
    expect(qrisKrom.items[0]).toMatchObject({
      amount: 20000,
      paymentMethod: 'QRIS',
      walletId: 'w-krom',
      walletName: 'Krom Bank',
      description: 'kopi',
    });

    const cashTx = parseChatInput('nasi 25rb cash', CATEGORIES, KEYWORDS, TODAY, WALLETS);
    expect(cashTx.items[0]).toMatchObject({
      amount: 25000,
      paymentMethod: 'Cash',
      walletId: 'w-cash',
      walletName: 'Cash',
      description: 'nasi',
    });

    const topup = parseChatInput('top up gopay 100k bca', CATEGORIES, KEYWORDS, TODAY, WALLETS);
    expect(topup.canAutoSave).toBe(true);
    expect(topup.items[0]).toMatchObject({
      type: 'pindah_dana',
      amount: 100000,
      walletId: 'w-bca',
      destinationWalletId: 'w-gopay',
    });

    const tarik = parseChatInput('tarik tunai 500k bca', CATEGORIES, KEYWORDS, TODAY, WALLETS);
    expect(tarik.canAutoSave).toBe(true);
    expect(tarik.items[0]).toMatchObject({
      type: 'pindah_dana',
      amount: 500000,
      walletId: 'w-bca',
      destinationWalletId: 'w-cash',
    });

    const pakaiKrom = parseChatInput('Bayar kos 1.4jt pakai Krom', CATEGORIES, KEYWORDS, TODAY, WALLETS);
    expect(pakaiKrom.items[0]).toMatchObject({
      amount: 1400000,
      walletId: 'w-krom',
      walletName: 'Krom Bank',
      description: 'Bayar kos',
    });

    const pakaiGopay = parseChatInput('Google Pro 86rb pakai GoPay', CATEGORIES, KEYWORDS, TODAY, WALLETS);
    expect(pakaiGopay.items[0]).toMatchObject({
      amount: 86000,
      paymentMethod: 'E-Wallet',
      walletId: 'w-gopay',
      walletName: 'GoPay',
      description: 'Google Pro',
    });
  });
});
