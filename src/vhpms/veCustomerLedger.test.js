import test from 'node:test'
import assert from 'node:assert/strict'
import { customerPaymentRows } from './veCustomerLedger.js'

test('splits a two-month payment without changing its recorded payment date or reference', () => {
  const rows = customerPaymentRows({ id: 'C1', dueDate: '2027-02-10' }, [{ id: 'order-1', cid: 'C1', date: '2026-12-05', category: 'Netflix 4K HD', amount: 200, months: 2, reference: 'TX-1' }])
  assert.deepEqual(rows.map((row) => [row.paidDate, row.amount, row.reference]), [['2026-12-05', 100, 'TX-1'], ['2026-12-05', 100, 'TX-1']])
  assert.deepEqual(rows.map((row) => row.timing), ['5 days early', '36 days early'])
})
