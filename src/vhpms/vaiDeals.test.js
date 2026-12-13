import test from 'node:test'
import assert from 'node:assert/strict'
import { DEAL_STATUSES, DELIVERY_STATUSES, depositDue, displayDealMoney, proposedPricing, quickView, totalsByCurrency, validateDeal, validatePricing } from './vaiDeals.js'

const base = { client_name: 'Example company', deal_status: 'Qualified', delivery_status: 'Not started' }

test('closed and delivered transitions require actual evidence and preserve blank versus zero', () => {
  assert.equal(validateDeal(base).closed_amount, null)
  assert.throws(() => validateDeal({ ...base, deal_status: 'Closed won', closed_amount: 25000, currency: 'ZMW' }), /close date/)
  assert.throws(() => validateDeal({ ...base, delivery_status: 'Delivered' }), /actual delivery date/)
  assert.throws(() => validateDeal({ ...base, closed_amount: 1, currency: 'ABC' }), /valid ISO currency/)
  const saved = validateDeal({ ...base, deal_status: 'Closed won', closed_amount: 0, currency: 'ZMW', close_date: '2026-12-20', deposit_received: 0 })
  assert.equal(saved.closed_amount, 0)
  assert.equal(saved.deposit_received, 0)
  assert.equal(saved.delivery_status, 'Not started')
  assert.equal(DEAL_STATUSES.length, 7)
  assert.equal(DELIVERY_STATUSES.length, 7)
})

test('client and prospect links remain distinct existing records', () => {
  const links = { clients: [{ id: 'client-1' }], prospects: [{ id: 'prospect-1' }] }
  assert.equal(validateDeal({ ...base, prospect_id: 'prospect-1' }, links).client_id, null)
  assert.throws(() => validateDeal({ ...base, client_id: 'prospect-1' }, links), /existing VAI client/)
  assert.throws(() => validateDeal({ ...base, client_id: 'client-1', prospect_id: 'prospect-1' }, links), /not both/)
})

test('deals keep currencies separate and deposits distinct from receipts', () => {
  const rows = [{ currency: 'ZMW', closed_amount: 25000 }, { currency: 'USD', closed_amount: 1000 }, { currency: 'ZMW', closed_amount: 50000 }, { currency: 'USD', closed_amount: null }]
  assert.deepEqual(totalsByCurrency(rows), [['USD', 1000], ['ZMW', 75000]])
  assert.equal(depositDue({ closed_amount: 25000, quoted_amount: 30000, deposit_received: 0, currency: 'ZMW' }, { deposit_pct: 40 }), 10000)
  assert.equal(displayDealMoney(null, 'ZMW'), '—')
  assert.equal(displayDealMoney(0, 'ZMW'), 'ZMW 0.00')
})

test('pricing bands are proposed ZMW settings and never converted to USD', () => {
  const rows = proposedPricing()
  assert.deepEqual(rows.map((row) => [row.tier, row.min_zmw, row.max_zmw]), [['Core', 25000, 49999], ['Growth', 50000, 99999], ['Advanced', 100000, 249999], ['Enterprise', 250000, 499999], ['Strategic', 500000, null]])
  assert.deepEqual(rows.map((row) => [row.deposit_pct, row.build_days, row.testing_days, row.rollout_days]), Array.from({ length: 5 }, () => [40, 30, 60, 30]))
  assert.equal(validatePricing({ ...rows[0], min_zmw: '25000' }).is_proposal, true)
})

test('quick views use the one deal record and do not infer delivery from payment', () => {
  const rows = [{ deal_status: 'Closed won', delivery_status: 'Building', deposit_received: 100 }, { deal_status: 'Closed won', delivery_status: 'Delivered', deposit_received: null }, { deal_status: 'Quoted', delivery_status: 'Not started' }]
  assert.equal(quickView(rows, 'closed').length, 2)
  assert.equal(quickView(rows, 'delivery').length, 1)
  assert.equal(quickView(rows, 'delivered').length, 1)
})
