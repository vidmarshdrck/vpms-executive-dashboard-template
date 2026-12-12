-- Read-only inventory for the existing VE project. Run in Supabase SQL Editor
-- before 20261203_ve_dashboard_extensions.sql. Every BLOCKER needs review;
-- "migration adds" rows are expected and will be added by that migration.
WITH expected(schema_name, table_name, base_columns, added_columns) AS (
  VALUES
    ('public', 'customers', ARRAY['cid','name','phone','products','status','total_spent','due_date','date_joined'], ARRAY['nickname','email','whatsapp_link','payment_transaction_id','payment_bank_transaction_id','payment_products']),
    ('public', 'orders', ARRAY['oid','date','amount','product','months','cid','status'], ARRAY['fund_account_id','transaction_id','txn_at','family_account_id','slot_no']),
    ('public', 'family_accounts', ARRAY['fid','aaid','product','due_date','paid_status','slots_total','slots_taken','slot_1','slot_2','slot_3','slot_4','slot_5'], ARRAY['email','owner_phone','whatsapp_link','activity_status']),
    ('public', 'account_agents', ARRAY['aaid','name','phone','email'], ARRAY[]::text[]),
    ('public', 'expenses', ARRAY['id','date','payee','amount','category','family_account_id','status'], ARRAY['fund_account_id','transaction_id','txn_at','slot_no','months']),
    ('public', 'marketing', ARRAY['id','date','channel','campaign','content_type','hook_used','cta_used','amount','impressions','clicks','conversions','cac'], ARRAY['scheduled_at','post_format','media_path','publication_status']),
    ('public', 'marketing_spend', ARRAY['id','date','channel','campaign','amount','impressions','clicks','conversions','cac'], ARRAY[]::text[]),
    ('public', 've_bank_accounts', ARRAY['id','label','bank','currency','account_last4','opening_balance','created_at'], ARRAY['reported_balance','cards']),
    ('public', 've_bank_transactions', ARRAY['id','account_id','txn_date','description','reference','amount','balance','category','orig_amount_usd','fx_rate'], ARRAY['txn_at','family_account_id','slot_no','months_paid','fx_quoted_at','fx_source','fx_evidence','transfer_group']),
    ('ve', 'products', ARRAY['id','name','category','is_shared_plan','slots_per_account','default_months','price_zmw','is_active'], ARRAY['activation_transaction_id','activation_bank_transaction_id'])
), required AS (
  SELECT e.schema_name, e.table_name, unnest(e.base_columns) AS column_name, 'BLOCKER' AS missing_kind FROM expected e
  UNION ALL
  SELECT e.schema_name, e.table_name, unnest(e.added_columns), 'migration adds' FROM expected e
)
SELECT r.schema_name || '.' || r.table_name AS relation, r.column_name, r.missing_kind
FROM required r
LEFT JOIN information_schema.columns c ON c.table_schema = r.schema_name
  AND c.table_name = r.table_name AND c.column_name = r.column_name
WHERE c.column_name IS NULL
ORDER BY r.missing_kind, relation, r.column_name;

-- Review existing RLS before using the browser dashboard. A disabled table
-- in an exposed schema can disclose records if broad grants are present.
SELECT n.nspname || '.' || c.relname AS relation, c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p') AND n.nspname IN ('public', 've')
  AND c.relname IN ('customers','orders','family_accounts','account_agents',
                    'expenses','marketing','marketing_spend','ve_bank_accounts',
                    've_bank_transactions','products','ve_budgets')
ORDER BY relation;

SELECT schemaname || '.' || tablename AS relation, policyname, roles, cmd
FROM pg_policies
WHERE schemaname IN ('public', 've')
  AND tablename IN ('customers','orders','family_accounts','account_agents',
                    'expenses','marketing','marketing_spend','ve_bank_accounts',
                    've_bank_transactions','products')
ORDER BY relation, policyname;

-- Grants and RLS are separate. VPMS signs in as authenticated; check both.
SELECT n.nspname || '.' || c.relname AS relation,
       has_schema_privilege('authenticated', n.nspname, 'USAGE') AS authenticated_schema_usage,
       has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_select,
       has_table_privilege('authenticated', c.oid, 'INSERT') AS authenticated_insert,
       has_table_privilege('authenticated', c.oid, 'UPDATE') AS authenticated_update,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_select
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p') AND n.nspname IN ('public', 've')
  AND c.relname IN ('customers','orders','family_accounts','account_agents',
                    'expenses','marketing','marketing_spend','ve_bank_accounts',
                    've_bank_transactions','products')
ORDER BY relation;

-- Check ID types and confirm the customer phone field can hold a full number.
SELECT c.table_schema || '.' || c.table_name AS relation, c.column_name, c.data_type, c.character_maximum_length
FROM information_schema.columns c
WHERE (c.table_schema, c.table_name, c.column_name) IN (
  ('public','customers','cid'), ('public','customers','phone'), ('public','orders','oid'), ('public','orders','cid'),
  ('public','family_accounts','fid'), ('public','family_accounts','aaid'),
  ('public','account_agents','aaid'), ('public','ve_bank_transactions','id'),
  ('ve','products','id'))
ORDER BY relation, c.column_name;

-- VPMS creates families, plans, and fund transactions without supplying IDs.
-- Each of these columns therefore needs a sequence, identity, or UUID default.
SELECT r.table_schema || '.' || r.table_name AS relation, r.column_name,
       c.data_type, c.column_default, c.is_identity,
       CASE WHEN c.column_name IS NULL THEN 'BLOCKER: column missing'
            WHEN c.column_default IS NULL AND c.is_identity <> 'YES' THEN 'BLOCKER: no generated ID'
            ELSE 'ready' END AS insert_id_status
FROM (VALUES ('public','family_accounts','fid'),
             ('public','ve_bank_transactions','id'),
             ('ve','products','id')) AS r(table_schema, table_name, column_name)
LEFT JOIN information_schema.columns c ON c.table_schema = r.table_schema
  AND c.table_name = r.table_name AND c.column_name = r.column_name
ORDER BY relation;
