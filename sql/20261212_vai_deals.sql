-- Review and apply manually. This migration does not create client or prospect rows.
-- The table is dedicated to the existing VAI business, not Vidmar Transport.
-- Run this file first in the Supabase SQL Editor. Then run the separate owner grant.

BEGIN;

CREATE TABLE IF NOT EXISTS public.vhpms_vai_deal_permissions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  can_read boolean NOT NULL DEFAULT false,
  can_write boolean NOT NULL DEFAULT false,
  CHECK (NOT can_write OR can_read)
);

CREATE TABLE IF NOT EXISTS public.vhpms_vai_deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL DEFAULT '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid
    CHECK (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid),
  client_name text NOT NULL CHECK (length(trim(client_name)) > 0),
  client_id text,
  prospect_id text,
  deal_status text NOT NULL DEFAULT 'Prospecting' CHECK (deal_status IN ('Prospecting','Qualified','Quoted','Negotiation','Closed won','Closed lost','On hold')),
  delivery_status text NOT NULL DEFAULT 'Not started' CHECK (delivery_status IN ('Not started','Building','User testing','Ready for rollout','Deploying','Delivered','On hold')),
  closed_amount numeric(18,2) CHECK (closed_amount >= 0),
  currency text CHECK (currency = ANY ('{AED,AFN,ALL,AMD,ANG,AOA,ARS,AUD,AWG,AZN,BAM,BBD,BDT,BGN,BHD,BIF,BMD,BND,BOB,BRL,BSD,BTN,BWP,BYN,BZD,CAD,CDF,CHF,CLP,CNY,COP,CRC,CUC,CUP,CVE,CZK,DJF,DKK,DOP,DZD,EGP,ERN,ETB,EUR,FJD,FKP,GBP,GEL,GHS,GIP,GMD,GNF,GTQ,GYD,HKD,HNL,HRK,HTG,HUF,IDR,ILS,INR,IQD,IRR,ISK,JMD,JOD,JPY,KES,KGS,KHR,KMF,KPW,KRW,KWD,KYD,KZT,LAK,LBP,LKR,LRD,LSL,LYD,MAD,MDL,MGA,MKD,MMK,MNT,MOP,MRU,MUR,MVR,MWK,MXN,MYR,MZN,NAD,NGN,NIO,NOK,NPR,NZD,OMR,PAB,PEN,PGK,PHP,PKR,PLN,PYG,QAR,RON,RSD,RUB,RWF,SAR,SBD,SCR,SDG,SEK,SGD,SHP,SLE,SLL,SOS,SRD,SSP,STN,SVC,SYP,SZL,THB,TJS,TMT,TND,TOP,TRY,TTD,TWD,TZS,UAH,UGX,USD,UYU,UZS,VES,VND,VUV,WST,XAF,XCD,XCG,XDR,XOF,XPF,XSU,YER,ZAR,ZMW,ZWG,ZWL}'::text[])),
  close_date date,
  delivered_on date,
  vpms_tier text CHECK (vpms_tier IN ('Core','Growth','Advanced','Enterprise','Strategic')),
  quoted_amount numeric(18,2) CHECK (quoted_amount >= 0),
  deposit_received numeric(18,2) CHECK (deposit_received >= 0),
  target_go_live date,
  next_step text,
  country text,
  notes text,
  build_milestone date,
  testing_milestone date,
  signoff_milestone date,
  rollout_milestone date,
  headcount integer CHECK (headcount >= 0),
  active_customers integer CHECK (active_customers >= 0),
  integrations text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (client_id IS NULL OR prospect_id IS NULL),
  CHECK (deal_status <> 'Closed won' OR (closed_amount IS NOT NULL AND currency IS NOT NULL AND close_date IS NOT NULL)),
  CHECK (delivery_status <> 'Delivered' OR delivered_on IS NOT NULL),
  CHECK ((closed_amount IS NULL AND quoted_amount IS NULL AND deposit_received IS NULL) OR currency IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.vhpms_vai_pricing_settings (
  business_id uuid NOT NULL DEFAULT '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid
    CHECK (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid),
  tier text NOT NULL CHECK (tier IN ('Core','Growth','Advanced','Enterprise','Strategic')),
  min_zmw numeric(18,2) NOT NULL CHECK (min_zmw >= 0),
  max_zmw numeric(18,2) CHECK (max_zmw >= min_zmw),
  deposit_pct numeric(5,2) NOT NULL DEFAULT 40 CHECK (deposit_pct BETWEEN 0 AND 100),
  build_days integer NOT NULL DEFAULT 30 CHECK (build_days >= 0),
  testing_days integer NOT NULL DEFAULT 60 CHECK (testing_days >= 0),
  rollout_days integer NOT NULL DEFAULT 30 CHECK (rollout_days >= 0),
  is_proposal boolean NOT NULL DEFAULT true CHECK (is_proposal),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, tier)
);

CREATE SCHEMA IF NOT EXISTS vhpms_private;
REVOKE ALL ON SCHEMA vhpms_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA vhpms_private TO authenticated;

CREATE OR REPLACE FUNCTION vhpms_private.vhpms_vai_check_deal_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vai, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required for VAI deals'; END IF;
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vai.clients WHERE id::text = NEW.client_id) THEN
    RAISE EXCEPTION 'Unknown VAI client';
  END IF;
  IF NEW.prospect_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vai.prospects WHERE id::text = NEW.prospect_id) THEN
    RAISE EXCEPTION 'Unknown VAI prospect';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS vhpms_vai_check_deal_link ON public.vhpms_vai_deals;
CREATE TRIGGER vhpms_vai_check_deal_link BEFORE INSERT OR UPDATE ON public.vhpms_vai_deals
FOR EACH ROW EXECUTE FUNCTION vhpms_private.vhpms_vai_check_deal_link();

CREATE OR REPLACE FUNCTION vhpms_private.vhpms_vai_deal_links()
RETURNS TABLE(kind text, id text, name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vai, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = auth.uid() AND p.can_read) THEN
    RAISE EXCEPTION 'permission denied for VAI deals';
  END IF;
  RETURN QUERY SELECT 'client'::text, c.id::text, c.business_name::text FROM vai.clients c
    UNION ALL SELECT 'prospect'::text, p.id::text, p.business_name::text FROM vai.prospects p;
END $$;

CREATE OR REPLACE FUNCTION public.vhpms_vai_deal_links()
RETURNS TABLE(kind text, id text, name text)
LANGUAGE sql SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT * FROM vhpms_private.vhpms_vai_deal_links()
$$;

ALTER TABLE public.vhpms_vai_deal_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vhpms_vai_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vhpms_vai_pricing_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS own_deal_permission ON public.vhpms_vai_deal_permissions;
CREATE POLICY own_deal_permission ON public.vhpms_vai_deal_permissions FOR SELECT TO authenticated
USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS vai_deals_read ON public.vhpms_vai_deals;
CREATE POLICY vai_deals_read ON public.vhpms_vai_deals FOR SELECT TO authenticated
USING (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_read));
DROP POLICY IF EXISTS vai_deals_add ON public.vhpms_vai_deals;
CREATE POLICY vai_deals_add ON public.vhpms_vai_deals FOR INSERT TO authenticated
WITH CHECK (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_write));
DROP POLICY IF EXISTS vai_deals_edit ON public.vhpms_vai_deals;
CREATE POLICY vai_deals_edit ON public.vhpms_vai_deals FOR UPDATE TO authenticated
USING (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_write))
WITH CHECK (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_write));

DROP POLICY IF EXISTS vai_pricing_read ON public.vhpms_vai_pricing_settings;
CREATE POLICY vai_pricing_read ON public.vhpms_vai_pricing_settings FOR SELECT TO authenticated
USING (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_read));
DROP POLICY IF EXISTS vai_pricing_add ON public.vhpms_vai_pricing_settings;
CREATE POLICY vai_pricing_add ON public.vhpms_vai_pricing_settings FOR INSERT TO authenticated
WITH CHECK (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_write));
DROP POLICY IF EXISTS vai_pricing_edit ON public.vhpms_vai_pricing_settings;
CREATE POLICY vai_pricing_edit ON public.vhpms_vai_pricing_settings FOR UPDATE TO authenticated
USING (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_write))
WITH CHECK (business_id = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'::uuid AND EXISTS
  (SELECT 1 FROM public.vhpms_vai_deal_permissions p WHERE p.user_id = (select auth.uid()) AND p.can_write));

-- Supabase projects can grant authenticated broad privileges on new public tables
-- by default. Remove those grants before allowing only the operations below.
REVOKE ALL ON public.vhpms_vai_deal_permissions, public.vhpms_vai_deals, public.vhpms_vai_pricing_settings FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.vhpms_vai_deal_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.vhpms_vai_deals, public.vhpms_vai_pricing_settings TO authenticated;
REVOKE ALL ON FUNCTION vhpms_private.vhpms_vai_check_deal_link() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vhpms_private.vhpms_vai_deal_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vhpms_private.vhpms_vai_deal_links() TO authenticated;
REVOKE ALL ON FUNCTION public.vhpms_vai_deal_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vhpms_vai_deal_links() TO authenticated;

COMMIT;
