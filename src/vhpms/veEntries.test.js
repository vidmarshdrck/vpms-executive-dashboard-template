import test from 'node:test'
import assert from 'node:assert/strict'
import { compareBudgets, transferUsd, validateEntry } from './veEntries.js'

test('ZMW to USD transfers require a recorded FCB sell quote at the transaction time', () => {
  const base = { occurred_at: '2026-12-02T10:00', amount: '250', direction: 'transfer', from_currency: 'ZMW', to_currency: 'USD', to_account_id: 'destination' }
  assert.match(validateEntry('fund', base), /First Capital Bank/)
  assert.equal(validateEntry('fund', { ...base, fx_rate: '25', rate_quoted_at: '2026-12-02T10:00' }), '')
  assert.equal(transferUsd(250, 25), 10)
  assert.equal(transferUsd(250, 0), null)
})

test('budget comparisons use the selected category and month', () => {
  const entries = [{ id: '1', kind: 'budget', payload: { category: 'Airtime', planned_amount: 100, scheduled_on: '2026-12-05' } }]
  const expenses = [{ date: '2026-12-02', category: 'Airtime', amount: 40 }, { date: '2026-11-02', category: 'Airtime', amount: 10 }]
  assert.equal(compareBudgets(entries, expenses, 'Airtime')[0].actual, 40)
  assert.deepEqual(compareBudgets(entries, expenses, 'Content'), [])
})
