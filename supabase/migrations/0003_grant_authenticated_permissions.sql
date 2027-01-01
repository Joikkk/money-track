-- =========================================================
-- 0003_grant_authenticated_permissions.sql
-- Grant table & RPC permissions to Supabase `authenticated` role.
-- RLS policies (auth.uid() = user_id) still enforce strict per-user isolation.
-- =========================================================

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.categories,
  public.category_keywords,
  public.budgets,
  public.budget_months,
  public.transactions
TO authenticated;

GRANT EXECUTE ON FUNCTION public.ensure_month_budgets(DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_category(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.seed_default_categories() TO authenticated;
