-- Review and apply manually.
-- Daily to-do checklist shown on the VPMS Activities dashboard.
-- Rows are written each morning by the Daily todo refresh through the Supabase connector
-- (server side). A signed-in user can only read their own rows and tick them done or not done.

CREATE TABLE IF NOT EXISTS public.vhpms_daily_todo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  todo_date date NOT NULL,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 20),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 300),
  done boolean NOT NULL DEFAULT false,
  done_at timestamptz,
  source text NOT NULL DEFAULT 'daily_todo' CHECK (source = 'daily_todo'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, todo_date, position)
);

CREATE SCHEMA IF NOT EXISTS vhpms_private;
REVOKE ALL ON SCHEMA vhpms_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA vhpms_private TO authenticated;

CREATE OR REPLACE FUNCTION vhpms_private.vhpms_daily_todo_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.done_at := CASE WHEN NEW.done THEN now() ELSE NULL END;
  ELSIF NEW.done IS DISTINCT FROM OLD.done THEN
    NEW.done_at := CASE WHEN NEW.done THEN now() ELSE NULL END;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS vhpms_daily_todo_stamp ON public.vhpms_daily_todo;
CREATE TRIGGER vhpms_daily_todo_stamp BEFORE INSERT OR UPDATE ON public.vhpms_daily_todo
FOR EACH ROW EXECUTE FUNCTION vhpms_private.vhpms_daily_todo_stamp();

ALTER TABLE public.vhpms_daily_todo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_todo_read_own ON public.vhpms_daily_todo;
CREATE POLICY daily_todo_read_own ON public.vhpms_daily_todo FOR SELECT TO authenticated
USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS daily_todo_tick_own ON public.vhpms_daily_todo;
CREATE POLICY daily_todo_tick_own ON public.vhpms_daily_todo FOR UPDATE TO authenticated
USING (user_id = (select auth.uid()))
WITH CHECK (user_id = (select auth.uid()));

REVOKE ALL ON public.vhpms_daily_todo FROM anon, PUBLIC, authenticated;
GRANT SELECT ON public.vhpms_daily_todo TO authenticated;
GRANT UPDATE (done) ON public.vhpms_daily_todo TO authenticated;
REVOKE ALL ON FUNCTION vhpms_private.vhpms_daily_todo_stamp() FROM PUBLIC, anon, authenticated;
