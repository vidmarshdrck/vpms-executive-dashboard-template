import assert from 'node:assert/strict'
import test from 'node:test'
import { accountDailyRows, accountInsight, familySummary, fundSummary } from './vePageSummaries.js'

test('family LTV counts an owner once even with several product accounts', () => {
  assert.deepEqual(familySummary([
    { id: '1', agentId: 'FV1', activity: 'Active', paidStatus: 'Paid', ownerLtv: 200 },
    { id: '2', agentId: 'FV1', activity: 'Inactive', paidStatus: 'Unpaid', ownerLtv: 200 },
  ]), { total: 2, active: 1, disabled: 1, paid: 1, unpaid: 1, ltv: 200 })
})

test('fund totals deduplicate imported receipts and exclude both transfer legs from net movement', () => {
  const rows = [
    { id: 'order-1', source: 'Order', date: '2026-12-01', reference: 'A1', direction: 'in', amount: 100, currency: 'ZMW' },
    { id: 'bank-1', source: 'Bank', date: '2026-12-01', reference: 'A1', direction: 'in', amount: 100, currency: 'ZMW' },
    { id: 'expense-1', date: '2026-12-02', direction: 'out', amount: 40, currency: 'ZMW' },
    { id: 'bank-2', date: '2026-12-03', direction: 'out', amount: 20, currency: 'ZMW', transferGroup: 'move-1' },
    { id: 'bank-3', date: '2026-12-03', direction: 'in', amount: 20, currency: 'ZMW', transferGroup: 'move-1' },
  ]
  assert.deepEqual(fundSummary(rows), { counts: { income: 1, expenses: 1, transfers: 1, total: 3 }, totals: { income: 100, expenses: 40, transfers: 20, net: 60 } })
})

test('two allocations from one source retain their full amount', () => {
  const shared = { source: 'Order', date: '2026-12-01', reference: 'COMBO', direction: 'in', amount: 100, currency: 'ZMW' }
  const result = fundSummary([{ ...shared, id: 'netflix' }, { ...shared, id: 'spotify' }])
  assert.equal(result.counts.income, 1)
  assert.equal(result.totals.income, 200)
})

test('an imported bank receipt matching a split product payment is not added again', () => {
  const shared = { date: '2026-12-01', reference: 'COMBO', direction: 'in', currency: 'ZMW' }
  const result = fundSummary([
    { ...shared, id: 'netflix', source: 'Order', amount: 100 },
    { ...shared, id: 'spotify', source: 'Order', amount: 100 },
    { ...shared, id: 'bank', source: 'Bank', amount: 200 },
  ])
  assert.equal(result.counts.income, 1)
  assert.equal(result.totals.income, 200)
})

test('account insights follow recorded balances and period movements', () => {
  assert.equal(accountInsight({ balance: -2, activity: 1, expenses: 0, income: 0 }).status, 'At risk')
  assert.equal(accountInsight({ balance: 10, activity: 2, expenses: 20, income: 5 }).status, 'Watch')
  assert.equal(accountInsight({ balance: null }).status, 'Review balance')
})

test('daily account activity uses only recorded dates in the selected period', () => {
  const accounts = [{ id: 'mtn', name: 'MTN', currency: 'ZMW' }]
  const rows = accountDailyRows(accounts, [
    { accountId: 'mtn', date: '2026-12-01', amount: 100 },
    { accountId: 'mtn', date: '2026-12-01', amount: -40 },
    { accountId: 'mtn', date: '2026-11-30', amount: 80 },
  ], '2026-12-01', '2026-12-31')
  assert.equal(rows.length, 1)
  assert.deepEqual([rows[0].count, rows[0].income, rows[0].expenses], [2, 100, 40])
})
