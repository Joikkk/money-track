-- Money Track — Migration 0007: Wallet Sort Order
-- Safe & idempotent: can be re-run in Supabase SQL Editor.

ALTER TABLE public.wallets
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

-- Backfill sequential sort_order per user for existing wallets
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at ASC, name ASC) - 1 AS rn
  FROM public.wallets
)
UPDATE public.wallets w
   SET sort_order = ranked.rn
  FROM ranked
 WHERE w.id = ranked.id
   AND w.sort_order = 0;

CREATE INDEX IF NOT EXISTS idx_wallets_user_sort
  ON public.wallets (user_id, sort_order ASC, name ASC)
  WHERE archived_at IS NULL;
