-- =========================================================
-- 0002_update_default_seed.sql
-- Update seed_default_categories() and remove_category() to 12 default categories
-- + Tanpa Kategori fallback + historical keyword dictionary (idempotent).
-- =========================================================

CREATE OR REPLACE FUNCTION public.remove_category(p_category_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_this_month DATE := date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.categories
    WHERE id = p_category_id
      AND lower(name) IN ('tanpa kategori', 'lainnya', 'pemasukan')
  ) THEN
    RAISE EXCEPTION 'Kategori bawaan sistem tidak bisa dihapus';
  END IF;

  IF EXISTS (SELECT 1 FROM public.transactions WHERE category_id = p_category_id)
     OR EXISTS (SELECT 1 FROM public.budgets
                WHERE category_id = p_category_id AND period_month < v_this_month) THEN
    DELETE FROM public.budgets
    WHERE category_id = p_category_id AND period_month >= v_this_month;
    DELETE FROM public.category_keywords WHERE category_id = p_category_id;
    UPDATE public.categories SET archived_at = now() WHERE id = p_category_id;
  ELSE
    DELETE FROM public.categories WHERE id = p_category_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.seed_default_categories()
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cat_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- 1. Makanan & Minuman
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Makanan & Minuman', '#F97316', true, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, is_default = EXCLUDED.is_default, is_fixed = EXCLUDED.is_fixed, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'makan', 0), (v_uid, v_cat_id, 'nasi goreng', 5), (v_uid, v_cat_id, 'nasgor', 0),
    (v_uid, v_cat_id, 'ayam', 0), (v_uid, v_cat_id, 'geprek', 0), (v_uid, v_cat_id, 'soto', 0),
    (v_uid, v_cat_id, 'kopken', 0), (v_uid, v_cat_id, 'fore', 0), (v_uid, v_cat_id, 'kopi', 0),
    (v_uid, v_cat_id, 'warteg', 0), (v_uid, v_cat_id, 'kantin', 0), (v_uid, v_cat_id, 'padang', 0),
    (v_uid, v_cat_id, 'gembus', 0), (v_uid, v_cat_id, 'lawoek', 0), (v_uid, v_cat_id, 'salad', 0),
    (v_uid, v_cat_id, 'mcd', 0), (v_uid, v_cat_id, 'black shokuni', 5), (v_uid, v_cat_id, 'pondok pelangi', 5),
    (v_uid, v_cat_id, 'seiindoensia', 0), (v_uid, v_cat_id, 'obihiro', 0), (v_uid, v_cat_id, 'brownline', 0),
    (v_uid, v_cat_id, 'gegeran', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 2. Rumah (is_fixed = true)
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Rumah', '#EAB308', false, true)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, is_fixed = EXCLUDED.is_fixed, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'kost', 0), (v_uid, v_cat_id, 'bayar kost', 5), (v_uid, v_cat_id, 'laundry', 0),
    (v_uid, v_cat_id, 'pewangi', 0), (v_uid, v_cat_id, 'push vape', 5), (v_uid, v_cat_id, 'astro', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 3. Transportasi
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Transportasi', '#14B8A6', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'grab', 0), (v_uid, v_cat_id, 'gojek', 0), (v_uid, v_cat_id, 'mrt', 0),
    (v_uid, v_cat_id, 'flazz', 0), (v_uid, v_cat_id, 'parkir', 0), (v_uid, v_cat_id, 'bensin', 0),
    (v_uid, v_cat_id, 'oli', 0), (v_uid, v_cat_id, 'baterai', 0), (v_uid, v_cat_id, 'mobil', 0),
    (v_uid, v_cat_id, 'motor', 0), (v_uid, v_cat_id, 'alsut', 0), (v_uid, v_cat_id, 'allo', 0),
    (v_uid, v_cat_id, 'umn', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 4. Tagihan & Utilitas (is_fixed = true)
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Tagihan & Utilitas', '#6366F1', false, true)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, is_fixed = EXCLUDED.is_fixed, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'listrik', 0), (v_uid, v_cat_id, 'token', 0), (v_uid, v_cat_id, 'isi token', 5),
    (v_uid, v_cat_id, 'kuota', 0), (v_uid, v_cat_id, 'internet', 0), (v_uid, v_cat_id, 'wifi', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 5. Belanja
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Belanja', '#EC4899', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'jas hujan', 3), (v_uid, v_cat_id, 'kaos kaki', 3), (v_uid, v_cat_id, 'kolor', -1),
    (v_uid, v_cat_id, 'baju', -1), (v_uid, v_cat_id, 'shopee', -1), (v_uid, v_cat_id, 'bunga', -1),
    (v_uid, v_cat_id, 'wisuda', -1), (v_uid, v_cat_id, 'resign', -1)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 6. Hiburan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Hiburan', '#A855F7', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'spotify', 0), (v_uid, v_cat_id, 'xxi', 0), (v_uid, v_cat_id, 'google pro', 5),
    (v_uid, v_cat_id, 'vip', 0), (v_uid, v_cat_id, 'grab unlimited', 10), (v_uid, v_cat_id, 'ultah', 0),
    (v_uid, v_cat_id, 'photobooth', 0), (v_uid, v_cat_id, 'odesey', 0), (v_uid, v_cat_id, 'maxima', 0),
    (v_uid, v_cat_id, 'prj', 0), (v_uid, v_cat_id, 'moana', 0), (v_uid, v_cat_id, 'game', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 7. Belanja Harian
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Belanja Harian', '#22C55E', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'indomaret', 0), (v_uid, v_cat_id, 'groceries', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 8. Elektronik
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Elektronik', '#0EA5E9', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'charger', 0), (v_uid, v_cat_id, 'kabel', 0), (v_uid, v_cat_id, 'case', 0),
    (v_uid, v_cat_id, 'hp', 0), (v_uid, v_cat_id, 'anti gores', 5), (v_uid, v_cat_id, 'strap', 0),
    (v_uid, v_cat_id, 'huawei', 0), (v_uid, v_cat_id, 'band', 0), (v_uid, v_cat_id, 'dehumidifire', 0),
    (v_uid, v_cat_id, 'warnet', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 9. Olahraga
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Olahraga', '#10B981', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'badminton', 0), (v_uid, v_cat_id, 'lapangan badminton', 5),
    (v_uid, v_cat_id, 'sepeda', 0), (v_uid, v_cat_id, 'gbk', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 10. Perjalanan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Perjalanan', '#06B6D4', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'tiket', 0), (v_uid, v_cat_id, 'hotel', 0), (v_uid, v_cat_id, 'pesawat', 0),
    (v_uid, v_cat_id, 'kereta', 0), (v_uid, v_cat_id, 'travel', 0), (v_uid, v_cat_id, 'penginapan', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 11. Kesehatan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Kesehatan', '#EF4444', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'imboost', 0), (v_uid, v_cat_id, 'obat', 0), (v_uid, v_cat_id, 'vitamin', 0)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 12. Kecantikan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Kecantikan', '#F43F5E', false, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, archived_at = NULL
  RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'potong rambut', 5), (v_uid, v_cat_id, 'skincare', 0),
    (v_uid, v_cat_id, 'creatine', 0), (v_uid, v_cat_id, 'stevia', 0), (v_uid, v_cat_id, 'sikat gigi', 5)
  ON CONFLICT (user_id, keyword) DO NOTHING;

  -- 13. Tanpa Kategori (fallback)
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Tanpa Kategori', '#64748B', true, false)
  ON CONFLICT (user_id, name) DO UPDATE
    SET color = EXCLUDED.color, is_default = true, archived_at = NULL;
END;
$$;
