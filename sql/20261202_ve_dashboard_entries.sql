-- Apply in the VE Supabase project before enabling the new VE record forms.
-- These owner-scoped records supplement the existing VE source tables; they do
-- not rewrite historical customer, order, expense or bank records.
BEGIN;

CREATE TABLE IF NOT EXISTS public.ve_dashboard_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  kind text NOT NULL CHECK (kind IN ('customer','family','fund','account','budget','post')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  media_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ve_dashboard_entries_owner_kind_created
  ON public.ve_dashboard_entries (owner_id, kind, created_at DESC);
ALTER TABLE public.ve_dashboard_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ve_dashboard_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ve_dashboard_entries TO authenticated;
DROP POLICY IF EXISTS ve_dashboard_owner_select ON public.ve_dashboard_entries;
DROP POLICY IF EXISTS ve_dashboard_owner_insert ON public.ve_dashboard_entries;
DROP POLICY IF EXISTS ve_dashboard_owner_update ON public.ve_dashboard_entries;
DROP POLICY IF EXISTS ve_dashboard_owner_delete ON public.ve_dashboard_entries;
CREATE POLICY ve_dashboard_owner_select ON public.ve_dashboard_entries FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY ve_dashboard_owner_insert ON public.ve_dashboard_entries FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY ve_dashboard_owner_update ON public.ve_dashboard_entries FOR UPDATE TO authenticated USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY ve_dashboard_owner_delete ON public.ve_dashboard_entries FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid()));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('ve-dashboard-media', 've-dashboard-media', false, 104857600,
        ARRAY['image/jpeg','image/png','image/webp','video/mp4','video/quicktime'])
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS ve_dashboard_media_read ON storage.objects;
DROP POLICY IF EXISTS ve_dashboard_media_add ON storage.objects;
DROP POLICY IF EXISTS ve_dashboard_media_delete ON storage.objects;
CREATE POLICY ve_dashboard_media_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 've-dashboard-media' AND owner_id = (SELECT auth.uid())::text);
CREATE POLICY ve_dashboard_media_add ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 've-dashboard-media' AND owner_id = (SELECT auth.uid())::text);
CREATE POLICY ve_dashboard_media_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 've-dashboard-media' AND owner_id = (SELECT auth.uid())::text);

NOTIFY pgrst, 'reload schema';
COMMIT;
