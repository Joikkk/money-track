-- =========================================================
-- 0004_custom_multi_category_budgets.sql
-- Support custom budget names and multiple categories per budget (backward-compatible).
-- =========================================================

-- 1. Add custom name column to budgets and allow legacy category_id to be nullable
ALTER TABLE public.budgets
  ADD COLUMN IF NOT EXISTS name TEXT;

ALTER TABLE public.budgets
  ALTER COLUMN category_id DROP NOT NULL;

-- Backfill name from linked category for existing single-category budgets
UPDATE public.budgets b
SET name = c.name
FROM public.categories c
WHERE b.category_id = c.id
  AND (b.name IS NULL OR b.name = '');

-- Drop old 1-category-per-month unique index so custom/multi-category budgets are allowed
DROP INDEX IF EXISTS public.idx_budgets_user_month_category;

-- 2. Join table budget_categories (many-to-many)
CREATE TABLE IF NOT EXISTS public.budget_categories (
  budget_id UUID NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  PRIMARY KEY (budget_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_budget_categories_category
  ON public.budget_categories (category_id);

-- Backfill existing budgets.category_id into budget_categories
INSERT INTO public.budget_categories (budget_id, category_id)
SELECT id, category_id
FROM public.budgets
WHERE category_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 3. RLS & Grants for budget_categories
ALTER TABLE public.budget_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "budget_categories_owner_all" ON public.budget_categories;
CREATE POLICY "budget_categories_owner_all" ON public.budget_categories
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.budgets b
      WHERE b.id = budget_categories.budget_id
        AND b.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.budgets b
      WHERE b.id = budget_categories.budget_id
        AND b.user_id = auth.uid()
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.budget_categories TO authenticated;

-- 4. Update ensure_month_budgets RPC to copy custom names + budget_categories
CREATE OR REPLACE FUNCTION public.ensure_month_budgets(p_period_month DATE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_prev_month DATE;
  v_old_budget RECORD;
  v_new_budget_id UUID;
  v_active_cat_count INT;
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

  -- Cari bulan terakhir sebelumnya yang sudah disiapkan
  SELECT MAX(period_month) INTO v_prev_month
  FROM public.budget_months
  WHERE user_id = auth.uid() AND period_month < p_period_month;

  IF v_prev_month IS NULL THEN
    RETURN;
  END IF;

  FOR v_old_budget IN
    SELECT *
    FROM public.budgets
    WHERE user_id = auth.uid()
      AND period_month = v_prev_month
  LOOP
    -- Count non-archived categories linked via budget_categories (or legacy category_id)
    SELECT COUNT(*) INTO v_active_cat_count
    FROM public.categories c
    WHERE c.archived_at IS NULL
      AND (
        EXISTS (
          SELECT 1 FROM public.budget_categories bc
          WHERE bc.budget_id = v_old_budget.id AND bc.category_id = c.id
        )
        OR (
          NOT EXISTS (SELECT 1 FROM public.budget_categories bc WHERE bc.budget_id = v_old_budget.id)
          AND c.id = v_old_budget.category_id
        )
      );

    IF v_active_cat_count = 0 THEN
      CONTINUE;
    END IF;

    INSERT INTO public.budgets (user_id, category_id, name, period_month, amount_limit, rollover)
    VALUES (
      auth.uid(),
      v_old_budget.category_id,
      v_old_budget.name,
      p_period_month,
      v_old_budget.amount_limit,
      false
    )
    RETURNING id INTO v_new_budget_id;

    INSERT INTO public.budget_categories (budget_id, category_id)
    SELECT v_new_budget_id, c.id
    FROM public.categories c
    WHERE c.archived_at IS NULL
      AND (
        EXISTS (
          SELECT 1 FROM public.budget_categories bc
          WHERE bc.budget_id = v_old_budget.id AND bc.category_id = c.id
        )
        OR (
          NOT EXISTS (SELECT 1 FROM public.budget_categories bc WHERE bc.budget_id = v_old_budget.id)
          AND c.id = v_old_budget.category_id
        )
      )
    ON CONFLICT DO NOTHING;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_month_budgets(DATE) TO authenticated;
