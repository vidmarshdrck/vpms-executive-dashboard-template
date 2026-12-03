import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('VE extensions replay and category budgets remain owner scoped', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
      CREATE SCHEMA storage;
      CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      CREATE TABLE storage.objects (id serial PRIMARY KEY, bucket_id text, owner_id text, name text);
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA storage TO authenticated;
      GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated;
      CREATE TABLE public.ve_bank_transactions (id serial PRIMARY KEY, txn_date date, amount numeric);
      CREATE TABLE public.ve_bank_accounts (id text PRIMARY KEY);
      CREATE TABLE public.customers (cid text PRIMARY KEY);
      CREATE TABLE public.family_accounts (fid serial PRIMARY KEY);
      CREATE TABLE public.marketing (id serial PRIMARY KEY, date date);
    `)
    const sql = await readFile(new URL('./20261203_ve_dashboard_extensions.sql', import.meta.url), 'utf8')
    await db.exec(sql)
    await db.exec(sql)
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);`)
    await db.exec(`INSERT INTO public.ve_budgets (month, category, actual_source, planned_zmw) VALUES ('2026-12-01', 'Airtime', 'expenses', 100)`)
    assert.equal((await db.query('SELECT * FROM public.ve_budgets')).rows.length, 1)
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);`)
    assert.equal((await db.query('SELECT * FROM public.ve_budgets')).rows.length, 0)
    await assert.rejects(db.exec(`INSERT INTO public.ve_budgets (owner_id, month, category, actual_source, planned_zmw) VALUES ('00000000-0000-0000-0000-000000000001', '2026-12-01', 'Other', 'bank', 50)`), /row-level security/)
  } finally { await db.close() }
})
