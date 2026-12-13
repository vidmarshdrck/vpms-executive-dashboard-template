import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('VAI deal RLS allows only an explicitly permitted owner and validates links and status transitions', async () => {
  const db = new PGlite()
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth; CREATE SCHEMA vai;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
      CREATE TABLE vai.clients(id uuid PRIMARY KEY, business_name text);
      CREATE TABLE vai.prospects(id uuid PRIMARY KEY, business_name text);
      INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001','owner@example.test',now()),('00000000-0000-0000-0000-000000000002','staff@example.test',null);
      INSERT INTO vai.clients VALUES ('00000000-0000-0000-0000-000000000011','Example client');
      INSERT INTO vai.prospects VALUES ('00000000-0000-0000-0000-000000000012','Example prospect');`)
    const migration = await readFile(new URL('./20261212_vai_deals.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    const ownerGrant = await readFile(new URL('./20261213_vai_deals_owner_grant.sql', import.meta.url), 'utf8')
    await db.exec(ownerGrant.replace("'REPLACE_WITH_VERIFIED_OWNER_EMAIL'", "'owner@example.test'"))
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.vhpms_vai_deal_permissions")).rows[0].n, 1)
    assert.equal((await db.query("SELECT has_table_privilege('authenticated','public.vhpms_vai_deals','DELETE') AS allowed")).rows[0].allowed, false)
    await db.exec(`SET ROLE anon`)
    await assert.rejects(db.query('SELECT * FROM public.vhpms_vai_deals'), /permission denied/)
    await db.exec(`RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false)`)
    assert.equal((await db.query('SELECT * FROM public.vhpms_vai_deals')).rows.length, 0)
    await assert.rejects(db.query("INSERT INTO public.vhpms_vai_deals(client_name) VALUES ('Blocked')"), /row-level security/)
    await assert.rejects(db.query('SELECT * FROM public.vhpms_vai_deal_links()'), /permission denied/)
    await db.exec(`SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false)`)
    await assert.rejects(db.query("INSERT INTO public.vhpms_vai_deals(client_name,deal_status) VALUES ('Example','Closed won')"), /check constraint/)
    await assert.rejects(db.query("INSERT INTO public.vhpms_vai_deals(client_name,delivery_status) VALUES ('Example','Delivered')"), /check constraint/)
    await assert.rejects(db.query("INSERT INTO public.vhpms_vai_deals(client_name,client_id) VALUES ('Example','00000000-0000-0000-0000-000000000099')"), /Unknown VAI client/)
    await db.exec("INSERT INTO public.vhpms_vai_deals(client_name,client_id,deal_status,closed_amount,currency,close_date) VALUES ('Example client','00000000-0000-0000-0000-000000000011','Closed won',25000,'ZMW','2026-12-20')")
    assert.equal((await db.query('SELECT * FROM public.vhpms_vai_deals')).rows.length, 1)
    assert.equal((await db.query('SELECT * FROM public.vhpms_vai_deal_links()')).rows.length, 2)
    await db.exec(`SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false)`)
    assert.equal((await db.query('SELECT * FROM public.vhpms_vai_deals')).rows.length, 0)
    assert.equal((await db.query("UPDATE public.vhpms_vai_deals SET notes='tampered' RETURNING id")).rows.length, 0)
  } finally { await db.close() }
})
