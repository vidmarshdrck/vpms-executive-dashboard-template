# Run the VAI Deals schema in Supabase

Use the SQL Editor in the Supabase project that backs VPMS. These scripts prepare the existing Vidmar AI business (`vai`, ID `33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25`). They do not touch VE or Vidmar Transport, add client or prospect rows, or import Google Sheets data.

## 1. Check the existing source tables

Run this read-only query first. All three values must be non-null:

```sql
SELECT to_regclass('auth.users') AS auth_users,
       to_regclass('vai.clients') AS vai_clients,
       to_regclass('vai.prospects') AS vai_prospects;
```

The migration expects `vai.clients` and `vai.prospects` to have `id` and `business_name` columns. Stop if either table or those columns are missing.

```sql
SELECT table_name, column_name
FROM information_schema.columns
WHERE table_schema = 'vai'
  AND table_name IN ('clients', 'prospects')
  AND column_name IN ('id', 'business_name')
ORDER BY table_name, column_name;
```

This second query must return four rows.

## 2. Create the schema

Open and run the **entire** [20261212_vai_deals.sql](../sql/20261212_vai_deals.sql) in one SQL Editor execution. It is wrapped in a transaction. It creates `public.vhpms_vai_deal_permissions`, `public.vhpms_vai_deals`, `public.vhpms_vai_pricing_settings`, a private link validation/listing function, a public RPC wrapper, and RLS policies. It grants `authenticated` only the required read/add/edit operations; `anon` gets none. Running it twice is supported.

## 3. Identify and grant the owner

Check the **verified VPMS owner auth identity** by replacing the email in this read-only query:

```sql
SELECT id, email, email_confirmed_at
FROM auth.users
WHERE lower(email) = lower('REPLACE_WITH_VERIFIED_OWNER_EMAIL');
```

Confirm it returns exactly one row with a non-null `email_confirmed_at`. Then open [20261213_vai_deals_owner_grant.sql](../sql/20261213_vai_deals_owner_grant.sql), replace `REPLACE_WITH_VERIFIED_OWNER_EMAIL` **only in the `owner_email` declaration**, and run the entire file. It aborts unless exactly one verified auth user matches and grants access only to that user. Keep the guard comparison unchanged.

Do not grant other users until you decide their deal permissions. The owner can read and edit; other authenticated users see no deals, and users without a permission row cannot call the link listing RPC.

## 4. Verify the result

Run these read-only checks in SQL Editor:

```sql
SELECT c.relname, c.relrowsecurity
FROM pg_class c
WHERE c.oid IN (
  'public.vhpms_vai_deal_permissions'::regclass,
  'public.vhpms_vai_deals'::regclass,
  'public.vhpms_vai_pricing_settings'::regclass
)
ORDER BY c.relname;

SELECT has_table_privilege('anon', 'public.vhpms_vai_deals', 'SELECT') AS anon_can_read_deals,
       has_table_privilege('authenticated', 'public.vhpms_vai_deals', 'SELECT') AS signed_in_can_reach_deals,
       has_table_privilege('authenticated', 'public.vhpms_vai_deals', 'DELETE') AS signed_in_can_delete_deals;

SELECT u.id, u.email, p.can_read, p.can_write
FROM public.vhpms_vai_deal_permissions p
JOIN auth.users u ON u.id = p.user_id
ORDER BY u.email;
```

Expected: all three `relrowsecurity` values are `true`; table privileges are `false`, `true`, `false` in that order; the owner permission row is `true, true`. Table privilege alone does not bypass RLS. The owner must also sign in with that same auth identity. The GitHub Pages VAI preview keeps fictional browser-local records; running this SQL does not turn its edits into Supabase writes.

The migration is tested against a local PostgreSQL-compatible test database. It has **not** been executed against your Supabase project here. After applying it, check Supabase's database security advisors and test one owner sign-in plus one unpermitted sign-in before enabling the live VAI workspace.
