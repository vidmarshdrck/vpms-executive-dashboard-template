-- Apply before deploying the single-slot removal action. This function removes
-- only the selected seat and retains CONNECTED while another seat exists.
CREATE OR REPLACE FUNCTION public.ve_remove_family_member(
  p_source_fid bigint, p_source_slot smallint, p_cid text, p_target_fid bigint DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  source_row public.family_accounts%ROWTYPE;
  current_cid text;
  still_seated boolean;
BEGIN
  IF p_source_fid IS NULL OR p_source_slot IS NULL OR p_source_slot NOT BETWEEN 1 AND 5
    OR p_cid IS NULL OR NULLIF(trim(p_cid), '') IS NULL OR p_target_fid IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid family member removal';
  END IF;
  SELECT * INTO source_row FROM public.family_accounts WHERE fid = p_source_fid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Family account is unavailable'; END IF;
  current_cid := CASE p_source_slot
    WHEN 1 THEN source_row.slot_1 WHEN 2 THEN source_row.slot_2
    WHEN 3 THEN source_row.slot_3 WHEN 4 THEN source_row.slot_4
    WHEN 5 THEN source_row.slot_5 END;
  IF current_cid IS DISTINCT FROM p_cid THEN RAISE EXCEPTION 'Customer is no longer in that slot'; END IF;
  UPDATE public.family_accounts SET
    slot_1 = CASE WHEN p_source_slot = 1 THEN NULL ELSE slot_1 END,
    slot_2 = CASE WHEN p_source_slot = 2 THEN NULL ELSE slot_2 END,
    slot_3 = CASE WHEN p_source_slot = 3 THEN NULL ELSE slot_3 END,
    slot_4 = CASE WHEN p_source_slot = 4 THEN NULL ELSE slot_4 END,
    slot_5 = CASE WHEN p_source_slot = 5 THEN NULL ELSE slot_5 END,
    slots_taken = greatest(0, num_nonnulls(source_row.slot_1, source_row.slot_2, source_row.slot_3, source_row.slot_4, source_row.slot_5) - 1)
    WHERE fid = p_source_fid;
  SELECT EXISTS (
    SELECT 1 FROM public.family_accounts
    WHERE p_cid IN (slot_1, slot_2, slot_3, slot_4, slot_5)
  ) INTO still_seated;
  UPDATE public.customers SET status = CASE WHEN still_seated THEN 'CONNECTED' ELSE 'DISCONNECTED' END
    WHERE cid = p_cid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer could not be updated'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ve_remove_family_member(bigint, smallint, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ve_remove_family_member(bigint, smallint, text, bigint) TO authenticated;
