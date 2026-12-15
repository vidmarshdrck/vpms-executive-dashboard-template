-- Stage for the next deployed VE update. Apply before publishing this preview as production.
-- The provider charge is entered from VE's own invoices or statements; no public
-- list price is used as a substitute for the actual amount paid in Zambia.
ALTER TABLE ve.products
  ADD COLUMN IF NOT EXISTS provider_cost_usd numeric(12,2)
  CHECK (provider_cost_usd IS NULL OR provider_cost_usd >= 0);
