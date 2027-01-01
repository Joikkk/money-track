-- =========================================================
-- Money Tracking App — Initial Schema, RLS, & RPCs (PRD v3.2)
-- =========================================================

-- =========================================================
-- 1. CATEGORIES
-- =========================================================
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#64748B',
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_fixed BOOLEAN NOT NULL DEFAULT false, -- tagihan rutin: forecast tidak dikalikan
  archived_at TIMESTAMPTZ NULL,            -- terisi = kategori sudah dihapus pengguna, riwayat tetap ada
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT categories_user_name_unique UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_categories_user ON public.categories (user_id);

-- =========================================================
-- 2. CATEGORY_KEYWORDS
-- =========================================================
CREATE TABLE IF NOT EXISTS public.category_keywords (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  keyword TEXT NOT NULL,
  priority INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT category_keywords_lowercase CHECK (keyword = lower(trim(keyword))),
  CONSTRAINT category_keywords_user_kw_unique UNIQUE (user_id, keyword)
);

CREATE INDEX IF NOT EXISTS idx_category_keywords_user ON public.category_keywords (user_id, priority DESC);

-- =========================================================
-- 3. BUDGETS (selalu per kategori; total dihitung otomatis, tidak disimpan)
-- =========================================================
CREATE TABLE IF NOT EXISTS public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  period_month DATE NOT NULL, -- selalu YYYY-MM-01
  amount_limit BIGINT NOT NULL CHECK (amount_limit > 0),
  rollover BOOLEAN NOT NULL DEFAULT false, -- reserved, non-aktif di v1
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT budgets_period_first_day CHECK (EXTRACT(DAY FROM period_month) = 1)
);

-- Unik: 1 budget per kategori per user per bulan
CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_user_month_category
  ON public.budgets (user_id, period_month, category_id);

-- Penanda bulan yang sudah disiapkan, agar budget yang dihapus tidak tersalin ulang
CREATE TABLE IF NOT EXISTS public.budget_months (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_month DATE NOT NULL CHECK (EXTRACT(DAY FROM period_month) = 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, period_month)
);

-- =========================================================
-- 4. TRANSACTIONS
-- =========================================================
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id UUID NULL REFERENCES public.categories(id) ON DELETE RESTRICT, -- NULL hanya untuk pindah_dana
  type TEXT NOT NULL DEFAULT 'expense' CHECK (type IN ('expense', 'income', 'talangin', 'pindah_dana')),
  amount BIGINT NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL,
  raw_input TEXT NOT NULL,
  payment_method TEXT NULL CHECK (
    payment_method IS NULL OR payment_method IN ('QRIS', 'Cash', 'Transfer', 'E-Wallet', 'Kartu')
  ),
  tx_date DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date), -- WIB, bukan UTC
  is_reimbursed BOOLEAN NOT NULL DEFAULT false,
  reimbursed_at TIMESTAMPTZ NULL,
  split_group_id UUID NULL, -- menautkan 2 baris hasil split bill (expense + talangin)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT transactions_category_required CHECK ((type = 'pindah_dana') = (category_id IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_date
  ON public.transactions (user_id, tx_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date
  ON public.transactions (user_id, type, tx_date);

CREATE INDEX IF NOT EXISTS idx_transactions_talangin_open
  ON public.transactions (user_id, tx_date DESC)
  WHERE type = 'talangin' AND is_reimbursed = false;

-- =========================================================
-- 5. ROW LEVEL SECURITY (RLS)
-- =========================================================
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_keywords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "categories_owner_all" ON public.categories;
CREATE POLICY "categories_owner_all" ON public.categories
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "category_keywords_owner_all" ON public.category_keywords;
CREATE POLICY "category_keywords_owner_all" ON public.category_keywords
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "budgets_owner_all" ON public.budgets;
CREATE POLICY "budgets_owner_all" ON public.budgets
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "budget_months_owner_all" ON public.budget_months;
CREATE POLICY "budget_months_owner_all" ON public.budget_months
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "transactions_owner_all" ON public.transactions;
CREATE POLICY "transactions_owner_all" ON public.transactions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- =========================================================
-- 6. RPC: ensure_month_budgets
-- =========================================================
CREATE OR REPLACE FUNCTION public.ensure_month_budgets(p_period_month DATE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_prev_month DATE;
BEGIN
  -- Bulan yang belum tiba tidak disiapkan
  IF p_period_month > (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RETURN;
  END IF;

  -- Tandai bulan ini; berhenti jika sudah pernah disiapkan
  INSERT INTO public.budget_months (user_id, period_month)
  VALUES (auth.uid(), p_period_month)
  ON CONFLICT DO NOTHING;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Cari bulan terakhir sebelumnya yang sudah disiapkan (boleh tanpa budget)
  SELECT MAX(period_month) INTO v_prev_month
  FROM public.budget_months
  WHERE user_id = auth.uid() AND period_month < p_period_month;

  IF v_prev_month IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.budgets (user_id, category_id, period_month, amount_limit, rollover)
  SELECT auth.uid(), b.category_id, p_period_month, b.amount_limit, false
  FROM public.budgets b
  JOIN public.categories c ON c.id = b.category_id
  WHERE b.user_id = auth.uid()
    AND b.period_month = v_prev_month
    AND c.archived_at IS NULL;
END;
$$;

-- =========================================================
-- 7. RPC: remove_category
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
    WHERE id = p_category_id AND (is_default OR name = 'Pemasukan')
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
    DELETE FROM public.categories WHERE id = p_category_id; -- budget & keyword ikut terhapus
  END IF;
END;
$$;

-- =========================================================
-- 8. RPC: seed_default_categories (callable per authenticated user)
-- =========================================================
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

  -- Skip if user already has categories
  IF EXISTS (SELECT 1 FROM public.categories WHERE user_id = v_uid) THEN
    RETURN;
  END IF;

  -- 1. Makanan & Minuman
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Makanan & Minuman', '#F97316', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'makan', 0), (v_uid, v_cat_id, 'makan siang', 0), (v_uid, v_cat_id, 'makan malam', 0),
    (v_uid, v_cat_id, 'sarapan', 0), (v_uid, v_cat_id, 'kopi', 0), (v_uid, v_cat_id, 'ngopi', 0),
    (v_uid, v_cat_id, 'minum', 0), (v_uid, v_cat_id, 'jajan', 0), (v_uid, v_cat_id, 'gofood', 0),
    (v_uid, v_cat_id, 'grabfood', 0), (v_uid, v_cat_id, 'warteg', 0), (v_uid, v_cat_id, 'bakso', 0),
    (v_uid, v_cat_id, 'nasi', 0), (v_uid, v_cat_id, 'snack', 0)
  ON CONFLICT DO NOTHING;

  -- 2. Shopping
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Shopping', '#EC4899', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'baju', 0), (v_uid, v_cat_id, 'celana', 0), (v_uid, v_cat_id, 'sepatu', 0),
    (v_uid, v_cat_id, 'belanja', 0), (v_uid, v_cat_id, 'tokopedia', 0), (v_uid, v_cat_id, 'shopee', 0),
    (v_uid, v_cat_id, 'mall', 0), (v_uid, v_cat_id, 'tas', 0), (v_uid, v_cat_id, 'elektronik', 0)
  ON CONFLICT DO NOTHING;

  -- 3. Kesehatan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Kesehatan', '#10B981', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'obat', 0), (v_uid, v_cat_id, 'apotek', 0), (v_uid, v_cat_id, 'dokter', 0),
    (v_uid, v_cat_id, 'klinik', 0), (v_uid, v_cat_id, 'rs', 0), (v_uid, v_cat_id, 'vitamin', 0),
    (v_uid, v_cat_id, 'bpjs', 0), (v_uid, v_cat_id, 'checkup', 0)
  ON CONFLICT DO NOTHING;

  -- 4. Kecantikan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Kecantikan', '#A855F7', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'skincare', 0), (v_uid, v_cat_id, 'salon', 0), (v_uid, v_cat_id, 'potong rambut', 0),
    (v_uid, v_cat_id, 'barbershop', 0), (v_uid, v_cat_id, 'parfum', 0), (v_uid, v_cat_id, 'kosmetik', 0),
    (v_uid, v_cat_id, 'sunscreen', 0)
  ON CONFLICT DO NOTHING;

  -- 5. Olahraga
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Olahraga', '#0EA5E9', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'gym', 0), (v_uid, v_cat_id, 'olahraga', 0), (v_uid, v_cat_id, 'futsal', 0),
    (v_uid, v_cat_id, 'badminton', 0), (v_uid, v_cat_id, 'padel', 0), (v_uid, v_cat_id, 'lari', 0),
    (v_uid, v_cat_id, 'baju olahraga', 10), (v_uid, v_cat_id, 'sepatu lari', 10), (v_uid, v_cat_id, 'renang', 0)
  ON CONFLICT DO NOTHING;

  -- 6. Hospitality & Hiburan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Hospitality & Hiburan', '#6366F1', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'nonton', 0), (v_uid, v_cat_id, 'bioskop', 0), (v_uid, v_cat_id, 'netflix', 0),
    (v_uid, v_cat_id, 'spotify', 0), (v_uid, v_cat_id, 'hotel', 0), (v_uid, v_cat_id, 'staycation', 0),
    (v_uid, v_cat_id, 'konser', 0), (v_uid, v_cat_id, 'game', 0), (v_uid, v_cat_id, 'nongkrong', 0)
  ON CONFLICT DO NOTHING;

  -- 7. Transportasi
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Transportasi', '#14B8A6', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'parkir', 0), (v_uid, v_cat_id, 'bensin', 0), (v_uid, v_cat_id, 'pertamax', 0),
    (v_uid, v_cat_id, 'gojek', 0), (v_uid, v_cat_id, 'grab', 0), (v_uid, v_cat_id, 'tol', 0),
    (v_uid, v_cat_id, 'ojol', 0), (v_uid, v_cat_id, 'kereta', 0), (v_uid, v_cat_id, 'mrt', 0),
    (v_uid, v_cat_id, 'busway', 0)
  ON CONFLICT DO NOTHING;

  -- 8. Tagihan & Rutin (is_fixed = true)
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Tagihan & Rutin', '#EAB308', false, true) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'listrik', 0), (v_uid, v_cat_id, 'pln', 0), (v_uid, v_cat_id, 'wifi', 0),
    (v_uid, v_cat_id, 'internet', 0), (v_uid, v_cat_id, 'pulsa', 0), (v_uid, v_cat_id, 'paket data', 0),
    (v_uid, v_cat_id, 'kos', 0), (v_uid, v_cat_id, 'kontrakan', 0), (v_uid, v_cat_id, 'air', 0),
    (v_uid, v_cat_id, 'pdam', 0)
  ON CONFLICT DO NOTHING;

  -- 9. Pemasukan
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Pemasukan', '#22C55E', false, false) RETURNING id INTO v_cat_id;
  INSERT INTO public.category_keywords (user_id, category_id, keyword, priority) VALUES
    (v_uid, v_cat_id, 'gaji', 0), (v_uid, v_cat_id, 'bonus', 0), (v_uid, v_cat_id, 'thr', 0),
    (v_uid, v_cat_id, 'freelance', 0), (v_uid, v_cat_id, 'dividen', 0), (v_uid, v_cat_id, 'refund', 0),
    (v_uid, v_cat_id, 'cashback', 0), (v_uid, v_cat_id, 'masuk', 0)
  ON CONFLICT DO NOTHING;

  -- 10. Lainnya (fallback)
  INSERT INTO public.categories (user_id, name, color, is_default, is_fixed)
  VALUES (v_uid, 'Lainnya', '#64748B', true, false);
END;
$$;
