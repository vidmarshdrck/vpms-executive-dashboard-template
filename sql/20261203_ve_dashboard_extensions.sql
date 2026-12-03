-- Extend VE's existing transactions and marketing records. The only new
-- record table is for monthly category budgets, which VE does not yet store.
BEGIN;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS nickname text,
  ADD COLUMN IF NOT EXISTS whatsapp_link text;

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
  ADD COLUMN IF NOT EXISTS family_account_id text,
  ADD COLUMN IF NOT EXISTS slot_no smallint,
  ADD COLUMN IF NOT EXISTS fx_quoted_at timestamptz,
  ADD COLUMN IF NOT EXISTS fx_source text,
  ADD COLUMN IF NOT EXISTS fx_evidence text,
  ADD COLUMN IF NOT EXISTS transfer_group uuid;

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
