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
    customer_id = first_row ->> 'customer_id',
    due_at_payment = (first_row ->> 'due_at_payment')::date,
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
    INSERT INTO public.ve_bank_transactions (account_id, customer_id, due_at_payment, txn_date, txn_at, amount, description, reference, category, family_account_id, slot_no, months_paid, transfer_group, orig_amount_usd, fx_rate, fx_quoted_at, fx_source, fx_evidence)
    VALUES ((second_row ->> 'account_id'), second_row ->> 'customer_id', (second_row ->> 'due_at_payment')::date, (second_row ->> 'txn_date')::date, (second_row ->> 'txn_at')::timestamptz, (second_row ->> 'amount')::numeric, second_row ->> 'description', second_row ->> 'reference', second_row ->> 'category', second_row ->> 'family_account_id', (second_row ->> 'slot_no')::smallint, (second_row ->> 'months_paid')::smallint, (second_row ->> 'transfer_group')::uuid, (second_row ->> 'orig_amount_usd')::numeric, (second_row ->> 'fx_rate')::numeric, (second_row ->> 'fx_quoted_at')::timestamptz, second_row ->> 'fx_source', second_row ->> 'fx_evidence');
  ELSE
    UPDATE public.ve_bank_transactions SET
      account_id = (second_row ->> 'account_id'), txn_date = (second_row ->> 'txn_date')::date,
      txn_at = (second_row ->> 'txn_at')::timestamptz, amount = (second_row ->> 'amount')::numeric,
      description = second_row ->> 'description', reference = second_row ->> 'reference',
      customer_id = second_row ->> 'customer_id',
      due_at_payment = (second_row ->> 'due_at_payment')::date,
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
