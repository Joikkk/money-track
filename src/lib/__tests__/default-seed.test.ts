import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES_SEED, FALLBACK_CATEGORY_NAME } from '../default-seed';
import { parseChatInput } from '../parser';
import type { Category, CategoryKeyword } from '../types';

const SEED_CATEGORIES: Category[] = DEFAULT_CATEGORIES_SEED.map((c, idx) => ({
  id: `cat-${idx}`,
  user_id: 'u1',
  name: c.name,
  color: c.color,
  is_default: c.is_default,
  is_fixed: c.is_fixed,
  archived_at: null,
}));

const SEED_KEYWORDS: CategoryKeyword[] = DEFAULT_CATEGORIES_SEED.flatMap((c, idx) =>
  c.keywords.map((kw, kIdx) => ({
    id: `kw-${idx}-${kIdx}`,
    user_id: 'u1',
    category_id: `cat-${idx}`,
    keyword: kw.keyword,
    priority: kw.priority,
  }))
);

describe('DEFAULT_CATEGORIES_SEED integrity', () => {
  it('contains 10 categories plus Tanpa Kategori fallback with zero duplicate keywords', () => {
    expect(DEFAULT_CATEGORIES_SEED).toHaveLength(11);
    const seen = new Set<string>();
    for (const cat of DEFAULT_CATEGORIES_SEED) {
      for (const kw of cat.keywords) {
        expect(kw.keyword).toBe(kw.keyword.trim().toLowerCase());
        expect(seen.has(kw.keyword)).toBe(false);
        seen.add(kw.keyword);
      }
    }
    const belanja = DEFAULT_CATEGORIES_SEED.find((c) => c.name === 'Belanja');
    expect(belanja?.keywords).toHaveLength(10);
    const kecKes = DEFAULT_CATEGORIES_SEED.find((c) => c.name === 'Kecantikan dan Kesehatan');
    expect(kecKes?.keywords).toHaveLength(8);
  });

  it('routes historical phrases to the right categories and unknown items to Tanpa Kategori', () => {
    const today = '2027-01-15';

    const grabUnl = parseChatInput('grab unlimited 50k', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(grabUnl.canAutoSave).toBe(true);
    expect(grabUnl.items[0].categoryName).toBe('Hiburan');

    const food = parseChatInput('black shokuni 85k qris', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(food.canAutoSave).toBe(true);
    expect(food.items[0].categoryName).toBe('Makanan & Minuman');

    const kost = parseChatInput('bayar kost 1.5jt', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(kost.canAutoSave).toBe(true);
    expect(kost.items[0].categoryName).toBe('Rumah');

    const token = parseChatInput('isi token 100k', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(token.canAutoSave).toBe(true);
    expect(token.items[0].categoryName).toBe('Tagihan & Utilitas');

    const sport = parseChatInput('lapangan badminton 120k', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(sport.canAutoSave).toBe(true);
    expect(sport.items[0].categoryName).toBe('Olahraga');

    const daily = parseChatInput('indomaret 35k', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(daily.canAutoSave).toBe(true);
    expect(daily.items[0].categoryName).toBe('Belanja');

    const beauty = parseChatInput('skincare 120k', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(beauty.canAutoSave).toBe(true);
    expect(beauty.items[0].categoryName).toBe('Kecantikan dan Kesehatan');

    const health = parseChatInput('obat 25k', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(health.canAutoSave).toBe(true);
    expect(health.items[0].categoryName).toBe('Kecantikan dan Kesehatan');

    const unknown = parseChatInput('beli barang asing 40k', SEED_CATEGORIES, SEED_KEYWORDS, today);
    expect(unknown.canAutoSave).toBe(false);
    expect(unknown.items[0].isCategoryUnknown).toBe(true);
    expect(unknown.items[0].categoryName).toBe(FALLBACK_CATEGORY_NAME);
  });
});
