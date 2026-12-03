-- Extend VE's existing transactions and marketing records. The only new
-- record table is for monthly category budgets, which VE does not yet store.
BEGIN;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS nickname text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS whatsapp_link text,
  ADD COLUMN IF NOT EXISTS payment_transaction_id text,
  ADD COLUMN IF NOT EXISTS payment_bank_transaction_id bigint,
  ADD COLUMN IF NOT EXISTS payment_products text[];

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS fund_account_id text,
  ADD COLUMN IF NOT EXISTS transaction_id text,
  ADD COLUMN IF NOT EXISTS txn_at timestamptz,
  ADD COLUMN IF NOT EXISTS family_account_id text,
  ADD COLUMN IF NOT EXISTS slot_no smallint;

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS fund_account_id text,
  ADD COLUMN IF NOT EXISTS transaction_id text,
  ADD COLUMN IF NOT EXISTS txn_at timestamptz,
  ADD COLUMN IF NOT EXISTS slot_no smallint;

ALTER TABLE public.family_accounts
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS owner_phone text,
  ADD COLUMN IF NOT EXISTS whatsapp_link text,
  ADD COLUMN IF NOT EXISTS activity_status text CHECK (activity_status IN ('Active', 'Inactive'));

ALTER TABLE public.ve_bank_accounts
  ADD COLUMN IF NOT EXISTS reported_balance numeric(14, 2),
  ADD COLUMN IF NOT EXISTS cards jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.ve_bank_transactions
  ADD COLUMN IF NOT EXISTS txn_at timestamptz,
  ADD COLUMN IF NOT EXISTS months_paid smallint CHECK (months_paid BETWEEN 1 AND 36),
  ADD COLUMN IF NOT EXISTS family_account_id text,
  ADD COLUMN IF NOT EXISTS slot_no smallint,
  ADD COLUMN IF NOT EXISTS fx_quoted_at timestamptz,
  ADD COLUMN IF NOT EXISTS fx_source text,
  ADD COLUMN IF NOT EXISTS fx_evidence text,
  ADD COLUMN IF NOT EXISTS transfer_group uuid;

CREATE UNIQUE INDEX IF NOT EXISTS customers_payment_bank_transaction_id_key
  ON public.customers (payment_bank_transaction_id)
  WHERE payment_bank_transaction_id IS NOT NULL;

ALTER TABLE ve.products
  ADD COLUMN IF NOT EXISTS activation_transaction_id text,
  ADD COLUMN IF NOT EXISTS activation_bank_transaction_id bigint;

CREATE UNIQUE INDEX IF NOT EXISTS products_activation_bank_transaction_id_key
  ON ve.products (activation_bank_transaction_id)
  WHERE activation_bank_transaction_id IS NOT NULL;

-- Owner-specified monthly prices. The product remains editable after rollout.
UPDATE ve.products
SET price_zmw = CASE lower(trim(name))
    WHEN 'netflix' THEN 100
    WHEN 'spotify' THEN 55
    WHEN 'apple music' THEN 55
    WHEN 'prime video' THEN 70
    WHEN 'super duolingo' THEN 50
  END,
  default_months = CASE WHEN lower(trim(name)) = 'super duolingo' THEN 3 ELSE 2 END
WHERE lower(trim(name)) IN ('netflix', 'spotify', 'apple music', 'prime video', 'super duolingo');

-- Replace one bank movement, including both legs of a transfer, in one
-- transaction. SECURITY INVOKER keeps the existing table RLS in force.
CREATE OR REPLACE FUNCTION public.ve_replace_bank_movement(p_id bigint, p_rows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  original public.ve_bank_transactions%ROWTYPE;
  sibling_id bigint;
  second_row jsonb;
  first_row jsonb;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) NOT IN (1, 2) THEN
    RAISE EXCEPTION 'Expected one movement or two transfer legs';
  END IF;
  SELECT * INTO original FROM public.ve_bank_transactions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction is unavailable'; END IF;
  IF original.transfer_group IS NOT NULL THEN
    IF (SELECT count(*) FROM public.ve_bank_transactions WHERE transfer_group = original.transfer_group) <> 2 THEN
      RAISE EXCEPTION 'Transfer group must contain exactly two legs';
    END IF;
    SELECT id INTO sibling_id FROM public.ve_bank_transactions
      WHERE transfer_group = original.transfer_group AND id <> p_id FOR UPDATE;
    IF sibling_id IS NULL THEN RAISE EXCEPTION 'Transfer partner is unavailable'; END IF;
  END IF;
  first_row := p_rows -> 0;
  second_row := p_rows -> 1;
  UPDATE public.ve_bank_transactions SET
    account_id = (first_row ->> 'account_id'),
    txn_date = (first_row ->> 'txn_date')::date,
    txn_at = (first_row ->> 'txn_at')::timestamptz,
    amount = (first_row ->> 'amount')::numeric,
    description = first_row ->> 'description',
    reference = first_row ->> 'reference',
    category = first_row ->> 'category',
    family_account_id = first_row ->> 'family_account_id',
    slot_no = (first_row ->> 'slot_no')::smallint,
    months_paid = (first_row ->> 'months_paid')::smallint,
    transfer_group = (first_row ->> 'transfer_group')::uuid,
    orig_amount_usd = (first_row ->> 'orig_amount_usd')::numeric,
    fx_rate = (first_row ->> 'fx_rate')::numeric,
    fx_quoted_at = (first_row ->> 'fx_quoted_at')::timestamptz,
    fx_source = first_row ->> 'fx_source',
    fx_evidence = first_row ->> 'fx_evidence'
    WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction could not be updated'; END IF;
  IF second_row IS NULL THEN
    IF sibling_id IS NOT NULL THEN
      DELETE FROM public.ve_bank_transactions WHERE id = sibling_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Transfer partner could not be removed'; END IF;
    END IF;
  ELSIF sibling_id IS NULL THEN
    INSERT INTO public.ve_bank_transactions (account_id, txn_date, txn_at, amount, description, reference, category, family_account_id, slot_no, months_paid, transfer_group, orig_amount_usd, fx_rate, fx_quoted_at, fx_source, fx_evidence)
    VALUES ((second_row ->> 'account_id'), (second_row ->> 'txn_date')::date, (second_row ->> 'txn_at')::timestamptz, (second_row ->> 'amount')::numeric, second_row ->> 'description', second_row ->> 'reference', second_row ->> 'category', second_row ->> 'family_account_id', (second_row ->> 'slot_no')::smallint, (second_row ->> 'months_paid')::smallint, (second_row ->> 'transfer_group')::uuid, (second_row ->> 'orig_amount_usd')::numeric, (second_row ->> 'fx_rate')::numeric, (second_row ->> 'fx_quoted_at')::timestamptz, second_row ->> 'fx_source', second_row ->> 'fx_evidence');
  ELSE
    UPDATE public.ve_bank_transactions SET
      account_id = (second_row ->> 'account_id'), txn_date = (second_row ->> 'txn_date')::date,
      txn_at = (second_row ->> 'txn_at')::timestamptz, amount = (second_row ->> 'amount')::numeric,
      description = second_row ->> 'description', reference = second_row ->> 'reference',
      category = second_row ->> 'category', family_account_id = second_row ->> 'family_account_id',
      slot_no = (second_row ->> 'slot_no')::smallint,
      months_paid = (second_row ->> 'months_paid')::smallint,
      transfer_group = (second_row ->> 'transfer_group')::uuid,
      orig_amount_usd = (second_row ->> 'orig_amount_usd')::numeric,
      fx_rate = (second_row ->> 'fx_rate')::numeric,
      fx_quoted_at = (second_row ->> 'fx_quoted_at')::timestamptz,
      fx_source = second_row ->> 'fx_source', fx_evidence = second_row ->> 'fx_evidence'
      WHERE id = sibling_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transfer partner could not be updated'; END IF;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ve_replace_bank_movement(bigint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ve_replace_bank_movement(bigint, jsonb) TO authenticated;

ALTER TABLE public.marketing
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz,
  ADD COLUMN IF NOT EXISTS post_format text,
  ADD COLUMN IF NOT EXISTS media_path text,
  ADD COLUMN IF NOT EXISTS publication_status text;

CREATE TABLE IF NOT EXISTS public.ve_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  month date NOT NULL,
  category text NOT NULL,
  actual_source text NOT NULL CHECK (actual_source IN ('bank', 'expenses')),
  planned_zmw numeric(14, 2) NOT NULL CHECK (planned_zmw > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, month, category, actual_source)
);
CREATE INDEX IF NOT EXISTS ve_budgets_owner_month ON public.ve_budgets (owner_id, month DESC);
ALTER TABLE public.ve_budgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ve_budgets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ve_budgets TO authenticated;
DROP POLICY IF EXISTS ve_budgets_owner_select ON public.ve_budgets;
DROP POLICY IF EXISTS ve_budgets_owner_insert ON public.ve_budgets;
DROP POLICY IF EXISTS ve_budgets_owner_update ON public.ve_budgets;
DROP POLICY IF EXISTS ve_budgets_owner_delete ON public.ve_budgets;
CREATE POLICY ve_budgets_owner_select ON public.ve_budgets FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY ve_budgets_owner_insert ON public.ve_budgets FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY ve_budgets_owner_update ON public.ve_budgets FOR UPDATE TO authenticated USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY ve_budgets_owner_delete ON public.ve_budgets FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid()));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('ve-post-media', 've-post-media', false, 104857600,
        ARRAY['image/jpeg','image/png','image/webp','video/mp4','video/quicktime'])
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS ve_post_media_read ON storage.objects;
DROP POLICY IF EXISTS ve_post_media_add ON storage.objects;
DROP POLICY IF EXISTS ve_post_media_delete ON storage.objects;
CREATE POLICY ve_post_media_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 've-post-media' AND owner_id = (SELECT auth.uid())::text);
CREATE POLICY ve_post_media_add ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 've-post-media' AND owner_id = (SELECT auth.uid())::text);
CREATE POLICY ve_post_media_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 've-post-media' AND owner_id = (SELECT auth.uid())::text);

NOTIFY pgrst, 'reload schema';
COMMIT;
