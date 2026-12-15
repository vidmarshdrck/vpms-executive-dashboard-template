import test from 'node:test'
import assert from 'node:assert/strict'
import { comboAmount, dueLabel, nextCustomerId, recentUnclaimedExpense, recentUnclaimedIncome } from './vePreviewRules.js'
import { plannedExpenseDays } from './veForecast.js'

test('preview IDs, recent receipts and combo prices follow VE rules', () => {
  assert.equal(nextCustomerId([{ cid: 'V001' }, { cid: 'V003' }]), 'V002')
  const transactions = [
    { id: 1, amount: 200, reference: 'OLD', date: '2026-10-01' },
    { id: 2, amount: 200, reference: 'CLAIMED', date: '2026-12-10' },
    { id: 3, amount: 200, reference: 'OPEN', date: '2026-12-11' },
    { id: 4, amount: -210, reference: 'BILL', date: '2026-12-11' },
  ]
  assert.deepEqual(recentUnclaimedIncome(transactions, [{ paymentBankTransactionId: 2 }], '2026-12-11').map((row) => row.reference), ['OPEN'])
  assert.deepEqual(recentUnclaimedExpense(transactions, [], '2026-12-11').map((row) => row.reference), ['BILL'])
  assert.deepEqual(comboAmount([{ name: 'Netflix 4KHD', price: 100 }, { name: 'Spotify', price: 55 }], ['Netflix 4KHD', 'Spotify'], 2), { amount: 290, discount: 20 })
  assert.equal(dueLabel('2026-12-11', '2026-12-11'), 'Due')
  assert.equal(dueLabel('2026-12-04', '2026-12-11'), '1W due')
})

test('forecast sums every active family bill and extends through Q1 2027', () => {
  const rows = plannedExpenseDays([
    { id: 1, plan: 'Netflix 4KHD', dueDate: '2026-12-15' },
    { id: 2, plan: 'Netflix 4KHD', dueDate: '2026-12-15' },
  ], [], { through: '2027-03-31', estimated_plan_zmw: { 'Netflix 4KHD': 210 }, boost_usd_per_day: 1, estimated_monthly_zmw: { Airtime: 200 } }, '2026-12-11')
  assert.equal(rows.get('2026-12-15').filter((row) => row.category === 'Plan subscription').reduce((total, row) => total + row.amount, 0), 420)
  assert.ok(rows.get('2027-03-31').some((row) => row.category === 'Boost post'))
})
