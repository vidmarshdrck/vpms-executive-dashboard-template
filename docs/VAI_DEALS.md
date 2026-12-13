# VAI Deals workspace

The Deals, Delivery and Pricing settings tabs belong to existing business ID `vai` (`33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25`). Vidmar Transport (`vt`) is separate. The optional “Vidma Technologies” label is a local preview in the VAI workspace; it does not rename a business or any stored record. “Vidma AI” describes the assistant showcase under that proposed branding.

The Google Sheet remains the manual tracker. This branch does not import it, sync it or populate client rows. Deals and Delivery read the same `public.vhpms_vai_deals` row. `client_id` and `prospect_id` are optional links to existing `vai.clients` and `vai.prospects`; a prospect is never inserted into clients by this workspace. `public.vhpms_vai_pricing_settings` stores proposed ZMW bands and timeline defaults, separate from deals. No exchange conversion is performed. Closed won totals are grouped by currency.

## Reviewable schema setup

Review [20261212_vai_deals.sql](../sql/20261212_vai_deals.sql) before applying it in a nonproduction Supabase project. The migration adds two VAI-only data tables, one explicit permission table, and functions that validate existing VAI links and list them for authorized users. It does not alter existing VAI or VE records. Row level policies require a permission row for reads and `can_write` for edits. The link listing function checks permission on the server. Grant the owner’s **verified auth user UUID** manually in the target environment, after checking the account identity:

```sql
INSERT INTO public.vhpms_vai_deal_permissions (user_id, can_read, can_write)
VALUES ('<verified-owner-auth-user-uuid>', true, true)
ON CONFLICT (user_id) DO UPDATE SET can_read = true, can_write = true;
```

Do not grant organizational users a permission row unless they are approved for deals. The interface only shows Add and Edit for the VPMS owner username and a server `can_write` permission; the database enforces the permission independently of the interface. A missing permission or failed read displays an access message, not zero revenue. The migration has not been applied to production by this branch.

The proposal bands are Core K25,000–49,999; Growth K50,000–99,999; Advanced K100,000–249,999; Enterprise K250,000–499,999; Strategic K500,000+. They are not approved price rules and are never copied into a USD quote. A million active customers calls for enterprise discovery, with no automatic price. The default deposit is 40% of the final amount when present, otherwise the quote. Deposit due and deposit actually received are separate. Build 30 days, testing/refinement 60 days and rollout 30 days are separately editable defaults. The rollout window has no assumed scheduling relationship to the first 90 days.

## CSV mapping for later reconciliation

Export the Sheet manually to CSV when a reconciliation workflow is approved. Preserve the Sheet as source until every row and currency has been reviewed. Headers map as follows:

| Sheet / CSV header | Deal column | Handling |
| --- | --- | --- |
| Client | `client_name` | Required name; does not create a `vai.clients` row |
| Deal status | `deal_status` | One of the seven supported deal statuses |
| Closed amount | `closed_amount` | Blank stays null; zero stays zero |
| Currency | `currency` | Agreed ISO 4217 code, such as ZMW or USD |
| Delivery status | `delivery_status` | One of the seven supported delivery statuses |
| Close date | `close_date` | ISO date in storage |
| Delivered on | `delivered_on` | Actual date required when Delivered |
| VPMS tier | `vpms_tier` | Core, Growth, Advanced, Enterprise or Strategic |
| Quoted amount | `quoted_amount` | In the deal's agreed currency |
| Deposit received | `deposit_received` | Actual receipt, not deposit due |
| Target go-live | `target_go_live` | ISO date in storage |
| Next step | `next_step` | Free text |
| Prospect ID | `prospect_id` | Only if it matches an existing VAI prospect |
| Deal ID | `id` | Stable UUID; preserve it when reconciling an existing deal |
| Country | `country` | Free text |
| Notes | `notes` | Free text |
| Client ID (optional) | `client_id` | Only if it matches an existing VAI client |
| Build milestone (optional) | `build_milestone` | ISO date |
| Testing milestone (optional) | `testing_milestone` | ISO date |
| Sign-off milestone (optional) | `signoff_milestone` | ISO date; no automatic status change |
| Rollout milestone (optional) | `rollout_milestone` | ISO date |
| Headcount (optional) | `headcount` | Whole number; blank stays null |
| Active customers (optional) | `active_customers` | Whole number; blank stays null |
| Integrations (optional) | `integrations` | Scoped free text |

An import must match an existing Deal ID before updating; otherwise it should request human review before creating a new deal. Never merge amounts from different currencies into one total. This branch contains no CSV importer.
