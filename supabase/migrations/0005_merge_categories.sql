-- =========================================================
-- 0005_merge_categories.sql
-- Merge:
--   1) "Belanja Harian" -> "Belanja" (keywords, transactions, budgets merged)
--   2) "Kecantikan" + "Kesehatan" -> "Kecantikan dan Kesehatan" (keywords, transactions, budgets merged)
-- Safe & idempotent per user.
-- =========================================================

DO $$
DECLARE
  v_user_id UUID;
  v_belanja_id UUID;
  v_belanja_harian_id UUID;
  v_kec_id UUID;
  v_kes_id UUID;
  v_kec_kes_id UUID;
  v_has_bc BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'budget_categories'
  ) INTO v_has_bc;

  FOR v_user_id IN SELECT DISTINCT user_id FROM public.categories LOOP
    -- -----------------------------------------------------
    -- 1. Merge "Belanja Harian" -> "Belanja"
    -- -----------------------------------------------------
    SELECT id INTO v_belanja_id
    FROM public.categories
    WHERE user_id = v_user_id AND name = 'Belanja'
    LIMIT 1;

    SELECT id INTO v_belanja_harian_id
    FROM public.categories
    WHERE user_id = v_user_id AND name = 'Belanja Harian'
    LIMIT 1;

    IF v_belanja_harian_id IS NOT NULL THEN
      IF v_belanja_id IS NULL THEN
        UPDATE public.categories
        SET name = 'Belanja', color = '#EC4899', archived_at = NULL
        WHERE id = v_belanja_harian_id
        RETURNING id INTO v_belanja_id;
      ELSE
        UPDATE public.category_keywords
        SET category_id = v_belanja_id
        WHERE user_id = v_user_id AND category_id = v_belanja_harian_id;

        UPDATE public.transactions
        SET category_id = v_belanja_id
        WHERE user_id = v_user_id AND category_id = v_belanja_harian_id;

        IF v_has_bc THEN
          INSERT INTO public.budget_categories (budget_id, category_id)
          SELECT budget_id, v_belanja_id
          FROM public.budget_categories
          WHERE category_id = v_belanja_harian_id
          ON CONFLICT DO NOTHING;

          DELETE FROM public.budget_categories
          WHERE category_id = v_belanja_harian_id;
        END IF;

        UPDATE public.budgets
        SET category_id = v_belanja_id
        WHERE user_id = v_user_id AND category_id = v_belanja_harian_id;

        DELETE FROM public.categories WHERE id = v_belanja_harian_id;
      END IF;
    END IF;

    -- -----------------------------------------------------
    -- 2. Merge "Kecantikan" + "Kesehatan" -> "Kecantikan dan Kesehatan"
    -- -----------------------------------------------------
    SELECT id INTO v_kec_kes_id
    FROM public.categories
    WHERE user_id = v_user_id AND name = 'Kecantikan dan Kesehatan'
    LIMIT 1;

    SELECT id INTO v_kec_id
    FROM public.categories
    WHERE user_id = v_user_id AND name = 'Kecantikan'
    LIMIT 1;

    SELECT id INTO v_kes_id
    FROM public.categories
    WHERE user_id = v_user_id AND name = 'Kesehatan'
    LIMIT 1;

    IF v_kec_id IS NOT NULL OR v_kes_id IS NOT NULL THEN
      IF v_kec_kes_id IS NULL THEN
        IF v_kec_id IS NOT NULL THEN
          UPDATE public.categories
          SET name = 'Kecantikan dan Kesehatan', color = '#F43F5E', archived_at = NULL
          WHERE id = v_kec_id
          RETURNING id INTO v_kec_kes_id;
          v_kec_id := NULL;
        ELSE
          UPDATE public.categories
          SET name = 'Kecantikan dan Kesehatan', color = '#F43F5E', archived_at = NULL
          WHERE id = v_kes_id
          RETURNING id INTO v_kec_kes_id;
          v_kes_id := NULL;
        END IF;
      END IF;

      -- Move remaining "Kecantikan" references if target already existed
      IF v_kec_id IS NOT NULL THEN
        UPDATE public.category_keywords
        SET category_id = v_kec_kes_id
        WHERE user_id = v_user_id AND category_id = v_kec_id;

        UPDATE public.transactions
        SET category_id = v_kec_kes_id
        WHERE user_id = v_user_id AND category_id = v_kec_id;

        IF v_has_bc THEN
          INSERT INTO public.budget_categories (budget_id, category_id)
          SELECT budget_id, v_kec_kes_id
          FROM public.budget_categories
          WHERE category_id = v_kec_id
          ON CONFLICT DO NOTHING;

          DELETE FROM public.budget_categories
          WHERE category_id = v_kec_id;
        END IF;

        UPDATE public.budgets
        SET category_id = v_kec_kes_id
        WHERE user_id = v_user_id AND category_id = v_kec_id;

        DELETE FROM public.categories WHERE id = v_kec_id;
      END IF;

      -- Move "Kesehatan" references
      IF v_kes_id IS NOT NULL THEN
        UPDATE public.category_keywords
        SET category_id = v_kec_kes_id
        WHERE user_id = v_user_id AND category_id = v_kes_id;

        UPDATE public.transactions
        SET category_id = v_kec_kes_id
        WHERE user_id = v_user_id AND category_id = v_kes_id;

        IF v_has_bc THEN
          INSERT INTO public.budget_categories (budget_id, category_id)
          SELECT budget_id, v_kec_kes_id
          FROM public.budget_categories
          WHERE category_id = v_kes_id
          ON CONFLICT DO NOTHING;

          DELETE FROM public.budget_categories
          WHERE category_id = v_kes_id;
        END IF;

        UPDATE public.budgets
        SET category_id = v_kec_kes_id
        WHERE user_id = v_user_id AND category_id = v_kes_id;

        DELETE FROM public.categories WHERE id = v_kes_id;
      END IF;
    END IF;
  END LOOP;
END;
$$;
