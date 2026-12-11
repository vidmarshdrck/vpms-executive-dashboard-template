-- Stage for the next deployed VE update. Apply before the new dashboard code.
ALTER TABLE public.ve_bank_transactions
  ADD COLUMN IF NOT EXISTS customer_id text REFERENCES public.customers(cid) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS due_at_payment date;
CREATE INDEX IF NOT EXISTS ve_bank_transactions_customer_id_idx
  ON public.ve_bank_transactions(customer_id) WHERE customer_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ve_replace_bank_movement(p_id bigint, p_rows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  original public.ve_bank_transactions%ROWTYPE;
  movement jsonb;
  entry_index integer;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'Expected one movement, two transfer legs, or two legs and a fee';
  END IF;
  SELECT * INTO original FROM public.ve_bank_transactions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction is unavailable'; END IF;
  IF original.transfer_group IS NOT NULL THEN
    PERFORM id FROM public.ve_bank_transactions WHERE transfer_group = original.transfer_group FOR UPDATE;
    DELETE FROM public.ve_bank_transactions WHERE transfer_group = original.transfer_group AND id <> p_id;
  END IF;
  movement := p_rows -> 0;
  UPDATE public.ve_bank_transactions SET
    account_id = movement ->> 'account_id',
    txn_date = (movement ->> 'txn_date')::date,
    txn_at = (movement ->> 'txn_at')::timestamptz,
    amount = (movement ->> 'amount')::numeric,
    description = movement ->> 'description',
    reference = movement ->> 'reference',
    customer_id = movement ->> 'customer_id',
    due_at_payment = (movement ->> 'due_at_payment')::date,
    category = movement ->> 'category',
    family_account_id = movement ->> 'family_account_id',
    slot_no = (movement ->> 'slot_no')::smallint,
    months_paid = (movement ->> 'months_paid')::smallint,
    transfer_group = (movement ->> 'transfer_group')::uuid,
    orig_amount_usd = (movement ->> 'orig_amount_usd')::numeric,
    fx_rate = (movement ->> 'fx_rate')::numeric,
    fx_quoted_at = (movement ->> 'fx_quoted_at')::timestamptz,
    fx_source = movement ->> 'fx_source',
    fx_evidence = movement ->> 'fx_evidence'
    WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction could not be updated'; END IF;
  FOR entry_index IN 1..jsonb_array_length(p_rows) - 1 LOOP
    movement := p_rows -> entry_index;
    INSERT INTO public.ve_bank_transactions (account_id, customer_id, due_at_payment, txn_date, txn_at, amount, description, reference, category, family_account_id, slot_no, months_paid, transfer_group, orig_amount_usd, fx_rate, fx_quoted_at, fx_source, fx_evidence)
    VALUES (movement ->> 'account_id', movement ->> 'customer_id', (movement ->> 'due_at_payment')::date, (movement ->> 'txn_date')::date, (movement ->> 'txn_at')::timestamptz, (movement ->> 'amount')::numeric, movement ->> 'description', movement ->> 'reference', movement ->> 'category', movement ->> 'family_account_id', (movement ->> 'slot_no')::smallint, (movement ->> 'months_paid')::smallint, (movement ->> 'transfer_group')::uuid, (movement ->> 'orig_amount_usd')::numeric, (movement ->> 'fx_rate')::numeric, (movement ->> 'fx_quoted_at')::timestamptz, movement ->> 'fx_source', movement ->> 'fx_evidence');
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.ve_replace_bank_movement(bigint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ve_replace_bank_movement(bigint, jsonb) TO authenticated;
