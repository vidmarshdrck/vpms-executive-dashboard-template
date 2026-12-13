-- Run only after 20261212_vai_deals.sql succeeds.
-- Replace the email below with the verified email of the VPMS owner auth user.
-- This script grants only that one existing user read and write access to VAI deals.
-- It creates no client, prospect, deal, or pricing rows.

BEGIN;
DO $$
DECLARE
  owner_email text := lower(trim('REPLACE_WITH_VERIFIED_OWNER_EMAIL'));
  owner_user_id uuid;
  matching_users integer;
BEGIN
  IF owner_email = lower('REPLACE_WITH_VERIFIED_OWNER_EMAIL') OR owner_email = '' THEN
    RAISE EXCEPTION 'Replace REPLACE_WITH_VERIFIED_OWNER_EMAIL with the verified VPMS owner email';
  END IF;

  SELECT count(*)
    INTO matching_users
    FROM auth.users
   WHERE lower(email) = owner_email
     AND email_confirmed_at IS NOT NULL;

  IF matching_users <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one verified auth user for %, found %', owner_email, matching_users;
  END IF;

  SELECT id INTO owner_user_id
    FROM auth.users
   WHERE lower(email) = owner_email
     AND email_confirmed_at IS NOT NULL;

  INSERT INTO public.vhpms_vai_deal_permissions (user_id, can_read, can_write)
  VALUES (owner_user_id, true, true)
  ON CONFLICT (user_id) DO UPDATE
    SET can_read = excluded.can_read,
        can_write = excluded.can_write;

  RAISE NOTICE 'Granted VAI deals access to verified auth user %', owner_user_id;
END $$;
COMMIT;
