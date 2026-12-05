-- Stage for the next deployed VE update. Not applied to production by the preview workflow.
CREATE OR REPLACE FUNCTION public.ve_move_family_member_to_slot(
  p_source_fid bigint, p_source_slot smallint, p_cid text, p_target_fid bigint, p_target_slot smallint
) RETURNS smallint LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  source_row public.family_accounts%ROWTYPE;
  target_row public.family_accounts%ROWTYPE;
  next_slot smallint;
  current_cid text;
BEGIN
  IF p_source_slot IS NULL OR p_source_slot NOT BETWEEN 1 AND 5 OR p_cid IS NULL OR NULLIF(trim(p_cid), '') IS NULL OR p_target_fid IS NULL
    OR p_target_fid = p_source_fid OR p_target_slot IS NULL OR p_target_slot NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Invalid family member move';
  END IF;
  PERFORM 1 FROM public.family_accounts
    WHERE fid = p_source_fid OR fid = p_target_fid ORDER BY fid FOR UPDATE;
  SELECT * INTO source_row FROM public.family_accounts WHERE fid = p_source_fid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source family account is unavailable'; END IF;
  current_cid := CASE p_source_slot
    WHEN 1 THEN source_row.slot_1 WHEN 2 THEN source_row.slot_2
    WHEN 3 THEN source_row.slot_3 WHEN 4 THEN source_row.slot_4
    WHEN 5 THEN source_row.slot_5 END;
  IF current_cid IS DISTINCT FROM p_cid THEN RAISE EXCEPTION 'Customer is no longer in that slot'; END IF;
  IF p_target_fid IS NOT NULL THEN
    SELECT * INTO target_row FROM public.family_accounts WHERE fid = p_target_fid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Destination family account is unavailable'; END IF;
    IF lower(trim(target_row.product)) IS DISTINCT FROM lower(trim(source_row.product)) THEN
      RAISE EXCEPTION 'Destination must have the same product';
    END IF;
    IF p_cid IN (target_row.slot_1, target_row.slot_2, target_row.slot_3, target_row.slot_4, target_row.slot_5) THEN
      RAISE EXCEPTION 'Customer already occupies the destination account';
    END IF;
    next_slot := p_target_slot;
    IF next_slot > target_row.slots_total OR NULLIF(CASE next_slot WHEN 1 THEN target_row.slot_1 WHEN 2 THEN target_row.slot_2 WHEN 3 THEN target_row.slot_3 WHEN 4 THEN target_row.slot_4 WHEN 5 THEN target_row.slot_5 END, '') IS NOT NULL THEN
      RAISE EXCEPTION 'Destination slot is occupied or unavailable';
    END IF;
  END IF;
  UPDATE public.family_accounts SET
    slot_1 = CASE WHEN p_source_slot = 1 THEN NULL ELSE slot_1 END,
    slot_2 = CASE WHEN p_source_slot = 2 THEN NULL ELSE slot_2 END,
    slot_3 = CASE WHEN p_source_slot = 3 THEN NULL ELSE slot_3 END,
    slot_4 = CASE WHEN p_source_slot = 4 THEN NULL ELSE slot_4 END,
    slot_5 = CASE WHEN p_source_slot = 5 THEN NULL ELSE slot_5 END,
    slots_taken = greatest(0, num_nonnulls(source_row.slot_1, source_row.slot_2, source_row.slot_3, source_row.slot_4, source_row.slot_5) - 1)
    WHERE fid = p_source_fid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source family account could not be updated'; END IF;
  IF next_slot IS NOT NULL THEN
    UPDATE public.family_accounts SET
      slot_1 = CASE WHEN next_slot = 1 THEN p_cid ELSE slot_1 END,
      slot_2 = CASE WHEN next_slot = 2 THEN p_cid ELSE slot_2 END,
      slot_3 = CASE WHEN next_slot = 3 THEN p_cid ELSE slot_3 END,
      slot_4 = CASE WHEN next_slot = 4 THEN p_cid ELSE slot_4 END,
      slot_5 = CASE WHEN next_slot = 5 THEN p_cid ELSE slot_5 END,
      slots_taken = num_nonnulls(target_row.slot_1, target_row.slot_2, target_row.slot_3, target_row.slot_4, target_row.slot_5) + 1
      WHERE fid = p_target_fid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Destination family account could not be updated'; END IF;
  END IF;
  UPDATE public.customers SET status = 'CONNECTED'
    WHERE cid = p_cid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer could not be updated'; END IF;
  RETURN next_slot;
END;
$$;
REVOKE ALL ON FUNCTION public.ve_move_family_member_to_slot(bigint, smallint, text, bigint, smallint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ve_move_family_member_to_slot(bigint, smallint, text, bigint, smallint) TO authenticated;
