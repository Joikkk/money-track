-- Money Track — Migration 0006: Wallets / Accounts & Atomic Balance Reconciliation
-- Safe & idempotent: can be re-run in Supabase SQL Editor.

-- 1. Create wallets table
CREATE TABLE IF NOT EXISTS public.wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('bank', 'e-wallet', 'cash')),
  balance BIGINT NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#0F172A',
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_wallets_user_active
  ON public.wallets (user_id)
  WHERE archived_at IS NULL;

-- 2. Add source & destination wallet references on transactions (nullable for backward compatibility)
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS wallet_id UUID NULL REFERENCES public.wallets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS destination_wallet_id UUID NULL REFERENCES public.wallets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_wallet
  ON public.transactions (user_id, wallet_id)
  WHERE wallet_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_dest_wallet
  ON public.transactions (user_id, destination_wallet_id)
  WHERE destination_wallet_id IS NOT NULL;

-- 3. Enable RLS + Policies + Grants
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wallets_owner_all ON public.wallets;
CREATE POLICY wallets_owner_all ON public.wallets
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wallets TO authenticated;

-- 4. Atomic wallet balance reconciliation trigger on transactions
CREATE OR REPLACE FUNCTION public.apply_tx_wallet_delta(
  p_user_id UUID,
  p_type TEXT,
  p_amount BIGINT,
  p_wallet_id UUID,
  p_dest_wallet_id UUID,
  p_sign INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_amt BIGINT := COALESCE(p_amount, 0) * p_sign;
BEGIN
  IF v_amt = 0 THEN
    RETURN;
  END IF;

  IF p_type IN ('expense', 'talangin') THEN
    IF p_wallet_id IS NOT NULL THEN
      UPDATE public.wallets
         SET balance = balance - v_amt,
             updated_at = now()
       WHERE id = p_wallet_id
         AND user_id = p_user_id;
    END IF;
  ELSIF p_type = 'income' THEN
    IF p_wallet_id IS NOT NULL THEN
      UPDATE public.wallets
         SET balance = balance + v_amt,
             updated_at = now()
       WHERE id = p_wallet_id
         AND user_id = p_user_id;
    END IF;
  ELSIF p_type = 'pindah_dana' THEN
    IF p_wallet_id IS NOT NULL THEN
      UPDATE public.wallets
         SET balance = balance - v_amt,
             updated_at = now()
       WHERE id = p_wallet_id
         AND user_id = p_user_id;
    END IF;
    IF p_dest_wallet_id IS NOT NULL THEN
      UPDATE public.wallets
         SET balance = balance + v_amt,
             updated_at = now()
       WHERE id = p_dest_wallet_id
         AND user_id = p_user_id;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_wallet_balance_on_tx_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.apply_tx_wallet_delta(
      NEW.user_id, NEW.type, NEW.amount, NEW.wallet_id, NEW.destination_wallet_id, 1
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.apply_tx_wallet_delta(
      OLD.user_id, OLD.type, OLD.amount, OLD.wallet_id, OLD.destination_wallet_id, -1
    );
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.type IS DISTINCT FROM NEW.type
       OR OLD.amount IS DISTINCT FROM NEW.amount
       OR OLD.wallet_id IS DISTINCT FROM NEW.wallet_id
       OR OLD.destination_wallet_id IS DISTINCT FROM NEW.destination_wallet_id THEN
      PERFORM public.apply_tx_wallet_delta(
        OLD.user_id, OLD.type, OLD.amount, OLD.wallet_id, OLD.destination_wallet_id, -1
      );
      PERFORM public.apply_tx_wallet_delta(
        NEW.user_id, NEW.type, NEW.amount, NEW.wallet_id, NEW.destination_wallet_id, 1
      );
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_wallet_balance ON public.transactions;
CREATE TRIGGER trg_sync_wallet_balance
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_wallet_balance_on_tx_change();

-- 5. Optional idempotent starter wallet RPC (seeds Cash if user has 0 wallets)
CREATE OR REPLACE FUNCTION public.seed_default_wallets()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cnt INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT COUNT(*) INTO v_cnt
    FROM public.wallets
   WHERE user_id = v_uid;

  IF v_cnt = 0 THEN
    INSERT INTO public.wallets (user_id, name, type, balance, color)
    VALUES (v_uid, 'Cash', 'cash', 0, '#10B981')
    ON CONFLICT (user_id, name) DO NOTHING;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.seed_default_wallets() TO authenticated;
