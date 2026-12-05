import test from 'node:test'
import assert from 'node:assert/strict'
import { monthlyPaymentAllocations } from './veCalendarAllocations.js'

test('a two month customer payment appears as two monthly calendar allocations', () => {
  const order = { id: 'order-1', source: 'Order', direction: 'in', date: '2026-11-03', amount: 200, months: 2, reference: 'CASH-1' }
  const allocations = monthlyPaymentAllocations([order])
  assert.deepEqual(allocations.map((row) => [row.date, row.amount]), [['2026-11-03', 100], ['2026-12-03', 100]])
  assert.equal(allocations[1].sourceTransactionId, order.id)
  assert.equal(order.amount, 200)
})

test('monthly allocation preserves total cents and clamps at month end', () => {
  const rows = monthlyPaymentAllocations([{ id: 'order-2', source: 'Order', direction: 'in', date: '2026-01-31', amount: 100, months: 3 }])
  assert.deepEqual(rows.map((row) => row.date), ['2026-01-31', '2026-02-28', '2026-03-31'])
  assert.deepEqual(rows.map((row) => row.amount), [33.33, 33.33, 33.34])
  assert.equal(rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0), 10000)
})

test('single month and non-order movements remain on their recorded dates', () => {
  const rows = [{ id: 'order-3', source: 'Order', direction: 'in', date: '2026-11-03', amount: 100, months: 1 }, { id: 'bank-1', source: 'Bank', direction: 'out', date: '2026-11-03', amount: 200, months: 2 }]
  assert.deepEqual(monthlyPaymentAllocations(rows), rows)
})

test('an income bank movement with months paid also allocates across months', () => {
  const rows = monthlyPaymentAllocations([{ id: 'bank-2', source: 'Bank', direction: 'in', date: '2026-11-03', amount: 200, months: 2 }])
  assert.deepEqual(rows.map((row) => [row.date, row.amount]), [['2026-11-03', 100], ['2026-12-03', 100]])
})
