import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { fundRows } from '../src/vhpms/veOperations.js'

test('VE migration rejects an earlier customer schema without changing it', async () => {
  const db = new PGlite()
  try {
    await db.exec("CREATE TABLE public.customers (uid text PRIMARY KEY, name text); INSERT INTO public.customers VALUES ('LEGACY-C1', 'Existing customer')")
    const sql = await readFile(new URL('./20261203_ve_dashboard_extensions.sql', import.meta.url), 'utf8')
    await assert.rejects(db.exec(sql), /missing base columns/)
    await db.exec('ROLLBACK')
    assert.equal((await db.query('SELECT name FROM public.customers WHERE uid = $1', ['LEGACY-C1'])).rows[0].name, 'Existing customer')
    assert.equal((await db.query("SELECT to_regclass('public.ve_budgets') AS relation")).rows[0].relation, null)
  } finally { await db.close() }
})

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
      CREATE TABLE public.ve_bank_transactions (id bigserial PRIMARY KEY, account_id text, txn_date date, amount numeric, description text, reference text, category text, balance numeric, orig_amount_usd numeric, fx_rate numeric);
      CREATE TABLE public.ve_bank_accounts (id text PRIMARY KEY);
      CREATE TABLE public.customers (cid text PRIMARY KEY, name text, status text);
      CREATE SCHEMA ve; CREATE TABLE ve.products (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, name text, price_zmw numeric, default_months integer);
      INSERT INTO ve.products (id, name, price_zmw, default_months) VALUES ('p1', 'Netflix', 88, 2), ('p2', 'Super Duolingo', 45, 3);
      CREATE TABLE public.orders (oid text PRIMARY KEY, cid text, tid text);
      INSERT INTO public.orders (oid, cid, tid) VALUES ('O1', 'C1', 'LEGACY-ORDER');
      CREATE TABLE public.expenses (id serial PRIMARY KEY, family_account_id text, fnb_transaction_ref text);
      INSERT INTO public.expenses (fnb_transaction_ref) VALUES ('LEGACY-EXPENSE');
      CREATE TABLE public.account_agents (aaid text PRIMARY KEY);
      CREATE TABLE public.family_accounts (fid serial PRIMARY KEY, aaid text, product text, slots_total integer, slots_taken integer, slot_1 text, slot_2 text, slot_3 text, slot_4 text, slot_5 text);
      CREATE TABLE public.marketing (id serial PRIMARY KEY, date date);
      ALTER TABLE public.customers ADD COLUMN phone text, ADD COLUMN products text[], ADD COLUMN total_spent numeric, ADD COLUMN due_date date, ADD COLUMN date_joined date;
      ALTER TABLE public.orders ADD COLUMN date date, ADD COLUMN amount numeric, ADD COLUMN product text, ADD COLUMN months integer, ADD COLUMN status text;
      ALTER TABLE public.account_agents ADD COLUMN name text, ADD COLUMN phone text, ADD COLUMN email text;
      ALTER TABLE public.family_accounts ADD COLUMN due_date date, ADD COLUMN paid_status text;
      ALTER TABLE public.expenses ADD COLUMN date date, ADD COLUMN payee text, ADD COLUMN amount numeric, ADD COLUMN category text, ADD COLUMN status text;
      ALTER TABLE public.marketing ADD COLUMN channel text, ADD COLUMN campaign text, ADD COLUMN content_type integer, ADD COLUMN hook_used text, ADD COLUMN cta_used text, ADD COLUMN amount numeric, ADD COLUMN impressions integer, ADD COLUMN clicks integer, ADD COLUMN conversions integer, ADD COLUMN cac numeric;
      CREATE TABLE public.marketing_spend (id serial PRIMARY KEY, date date, channel text, campaign text, amount numeric, impressions integer, clicks integer, conversions integer, cac numeric);
      ALTER TABLE public.ve_bank_accounts ADD COLUMN label text, ADD COLUMN bank text, ADD COLUMN currency text, ADD COLUMN account_last4 text, ADD COLUMN opening_balance numeric, ADD COLUMN created_at timestamptz;
      ALTER TABLE ve.products ADD COLUMN category text, ADD COLUMN is_shared_plan boolean, ADD COLUMN slots_per_account integer, ADD COLUMN is_active boolean;
      ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.family_accounts ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.account_agents ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.marketing ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.marketing_spend ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.ve_bank_accounts ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.ve_bank_transactions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ve.products ENABLE ROW LEVEL SECURITY;
      CREATE POLICY fixture_customers ON public.customers FOR ALL TO authenticated USING (true) WITH CHECK (true);
      CREATE POLICY fixture_families ON public.family_accounts FOR ALL TO authenticated USING (true) WITH CHECK (true);
      CREATE POLICY fixture_bank ON public.ve_bank_transactions FOR ALL TO authenticated USING (true) WITH CHECK (true);
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.ve_bank_transactions TO authenticated;
      GRANT SELECT, INSERT, UPDATE ON public.family_accounts, public.customers TO authenticated;
      GRANT USAGE ON SEQUENCE public.family_accounts_fid_seq TO authenticated;
      GRANT USAGE ON SEQUENCE public.ve_bank_transactions_id_seq TO authenticated;
    `)
    const sql = await readFile(new URL('./20261203_ve_dashboard_extensions.sql', import.meta.url), 'utf8')
    await db.exec(sql)
    await db.exec(sql)
    await db.exec(await readFile(new URL('./20261205_ve_remove_single_family_member.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('./20261205_ve_income_customer_link.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('./20261205_ve_provider_cost.sql', import.meta.url), 'utf8'))
    await db.exec('ALTER TABLE public.customers DISABLE ROW LEVEL SECURITY')
    await assert.rejects(db.exec(sql), /RLS is disabled on public.customers/)
    await db.exec('ROLLBACK; ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY')
    const inventory = await db.exec(await readFile(new URL('./20261204_ve_schema_preflight.sql', import.meta.url), 'utf8'))
    assert.deepEqual(inventory[0].rows, [])
    assert.equal((await db.query("SELECT transaction_id FROM public.orders WHERE oid = 'O1'")).rows[0].transaction_id, 'LEGACY-ORDER')
    assert.equal((await db.query("SELECT transaction_id FROM public.expenses WHERE id = 1")).rows[0].transaction_id, 'LEGACY-EXPENSE')
    await db.exec("INSERT INTO public.expenses (months) VALUES (1)")
    assert.equal((await db.query('SELECT months FROM public.expenses WHERE id = 2')).rows[0].months, 1)
    await assert.rejects(db.exec('INSERT INTO public.expenses (months) VALUES (0)'), /check constraint/)
    assert.deepEqual((await db.query("SELECT name, price_zmw, default_months FROM ve.products ORDER BY name")).rows.map((row) => [row.name, Number(row.price_zmw), row.default_months]), [['Netflix', 88, 2], ['Super Duolingo', 45, 3]])
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);`)
    await db.exec(`INSERT INTO public.ve_budgets (month, category, actual_source, planned_zmw) VALUES ('2026-12-01', 'Airtime', 'expenses', 100)`)
    assert.equal((await db.query('SELECT * FROM public.ve_budgets')).rows.length, 1)
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);`)
    assert.equal((await db.query('SELECT * FROM public.ve_budgets')).rows.length, 0)
    await assert.rejects(db.exec(`INSERT INTO public.ve_budgets (owner_id, month, category, actual_source, planned_zmw) VALUES ('00000000-0000-0000-0000-000000000001', '2026-12-01', 'Other', 'bank', 50)`), /row-level security/)
    await db.exec(`INSERT INTO public.ve_bank_transactions (account_id, txn_date, amount, description, reference, category) VALUES ('fnb', '2026-12-03', 100, 'Cash', 'Cash', 'Subscriptions')`)
    const accounts = [{ id: 'fnb', currency: 'ZMW' }, { id: 'usd', currency: 'USD' }]
    const rows = fundRows({ direction: 'transfer', account_id: 'fnb', to_account_id: 'usd', amount: 250, occurred_at: '2026-12-03T10:00', reference: 'T-1', fx_rate: 25, fx_quoted_at: '2026-12-03T09:59', fx_evidence: 'FCB quote T-1' }, accounts)
    await db.query('SELECT public.ve_replace_bank_movement($1, $2::jsonb)', [1, JSON.stringify(rows)])
    const paired = (await db.query('SELECT account_id, amount, reference, transfer_group FROM public.ve_bank_transactions ORDER BY id')).rows
    assert.deepEqual(paired.map((row) => Number(row.amount)), [-250, 10])
    assert.equal(paired[0].transfer_group, paired[1].transfer_group)
    assert.equal(paired[1].reference, 'T-1')
    const corrected = fundRows({ direction: 'transfer', account_id: 'fnb', to_account_id: 'usd', amount: 500, occurred_at: '2026-12-03T10:30', reference: 'T-1-corrected', fx_rate: 25, fx_quoted_at: '2026-12-03T10:29', fx_evidence: 'FCB quote T-1-corrected' }, accounts)
    await db.query('SELECT public.ve_replace_bank_movement($1, $2::jsonb)', [1, JSON.stringify(corrected)])
    const updated = (await db.query('SELECT amount, reference FROM public.ve_bank_transactions ORDER BY id')).rows
    assert.deepEqual(updated.map((row) => Number(row.amount)), [-500, 20])
    assert.deepEqual(updated.map((row) => row.reference), ['T-1-corrected', 'T-1-corrected'])
    await db.exec("INSERT INTO public.customers (cid, status) VALUES ('C1', 'CONNECTED')")
    const customerPayment = fundRows({ direction: 'income', account_id: 'fnb', payer_cid: 'C1', payer_due_date: '2026-12-10', payer_name: 'Test customer', amount: 200, occurred_at: '2026-12-03T12:00', reference: 'TEST-CUSTOMER', category: 'Netflix', months_paid: 2 }, accounts)
    await db.query('SELECT public.ve_replace_bank_movement($1, $2::jsonb)', [1, JSON.stringify(customerPayment)])
    assert.equal((await db.query('SELECT customer_id FROM public.ve_bank_transactions WHERE id = 1')).rows[0].customer_id, 'C1')
    assert.equal(new Date((await db.query('SELECT due_at_payment FROM public.ve_bank_transactions WHERE id = 1')).rows[0].due_at_payment).toISOString().slice(0, 10), '2026-12-10')
    await db.exec("INSERT INTO public.family_accounts (product, slots_total, slots_taken, slot_1) VALUES ('Netflix', 5, 1, 'C1'), ('Netflix', 5, 0, NULL), ('Spotify', 5, 1, 'C1')")
    await assert.rejects(db.query("SELECT public.ve_move_family_member(1::bigint, 1::smallint, 'C1', 3::bigint)"), /same product/)
    assert.equal((await db.query('SELECT slot_1 FROM public.family_accounts WHERE fid = 1')).rows[0].slot_1, 'C1')
    assert.equal((await db.query("SELECT public.ve_move_family_member(1::bigint, 1::smallint, 'C1', 2::bigint) AS slot")).rows[0].slot, 1)
    assert.deepEqual((await db.query('SELECT slot_1, slots_taken FROM public.family_accounts WHERE fid IN (1, 2) ORDER BY fid')).rows, [{ slot_1: null, slots_taken: 0 }, { slot_1: 'C1', slots_taken: 1 }])
    await db.query("SELECT public.ve_remove_family_member(2::bigint, 1::smallint, 'C1', NULL::bigint)")
    assert.equal((await db.query("SELECT status FROM public.customers WHERE cid = 'C1'")).rows[0].status, 'CONNECTED')
    assert.deepEqual((await db.query('SELECT slot_1 FROM public.family_accounts WHERE fid IN (2, 3) ORDER BY fid')).rows, [{ slot_1: null }, { slot_1: 'C1' }])
    await db.query("SELECT public.ve_disconnect_customer('C1')")
    assert.equal((await db.query("SELECT status FROM public.customers WHERE cid = 'C1'")).rows[0].status, 'DISCONNECTED')
    assert.deepEqual((await db.query('SELECT slot_1, slots_taken FROM public.family_accounts WHERE fid IN (2, 3) ORDER BY fid')).rows, [{ slot_1: null, slots_taken: 0 }, { slot_1: null, slots_taken: 0 }])
  } finally { await db.close() }
})
