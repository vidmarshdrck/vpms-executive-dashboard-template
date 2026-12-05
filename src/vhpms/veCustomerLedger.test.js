import test from 'node:test'
import assert from 'node:assert/strict'
import { customerPaymentRows } from './veCustomerLedger.js'

test('splits a two-month payment without changing its recorded payment date or reference', () => {
  const rows = customerPaymentRows({ id: 'C1', dueDate: '2027-02-10' }, [{ id: 'order-1', cid: 'C1', date: '2026-12-05', category: 'Netflix 4KHD', amount: 200, months: 2, reference: 'TX-1' }])
  assert.deepEqual(rows.map((row) => [row.paidDate, row.amount, row.reference]), [['2026-12-05', 100, 'TX-1'], ['2026-12-05', 100, 'TX-1']])
  assert.deepEqual(rows.map((row) => row.timing), ['5 days early', '36 days early'])
})

test('fund income links a unique payer and allocates a combo across products and months', () => {
  const customer = { id: 'C1', name: 'Sample Payer', dueDate: '2027-02-05' }
  const bank = [{ id: 'B1', date: '2026-12-05', amount: 310, category: 'Netflix 4KHD + Apple Music', description: 'Sample Payer', reference: 'TEST-1', monthsPaid: 2 }]
  const products = [{ name: 'Netflix 4KHD', price: 100 }, { name: 'Apple Music', price: 55 }]
  const rows = customerPaymentRows(customer, [], bank, [customer], products)
  assert.deepEqual(rows.map((row) => [row.product, row.amount, row.reference]), [['Netflix 4KHD', 100, 'TEST-1'], ['Netflix 4KHD', 100, 'TEST-1'], ['Apple Music', 55, 'TEST-1'], ['Apple Music', 55, 'TEST-1']])
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 310)
  assert.ok(rows.every((row) => row.paidDate === '2026-12-05' && row.dueDate))
  assert.equal(customerPaymentRows(customer, [], bank, [customer, { id: 'C2', name: 'Sample Payer' }], products).length, 0)
  assert.equal(customerPaymentRows(customer, [], [{ ...bank[0], customerId: 'C1' }], [customer, { id: 'C2', name: 'Sample Payer' }], products).length, 4)
})

test('a fund payment retains its original due date when the profile due date changes', () => {
  const customer = { id: 'C1', name: 'Sample Payer', dueDate: '2027-05-10' }
  const bank = [{ id: 'B2', customerId: 'C1', date: '2026-12-05', amount: 200, category: 'Netflix 4KHD', description: 'Sample Payer', reference: 'TEST-2', monthsPaid: 2, dueAtPayment: '2026-12-10' }]
  const rows = customerPaymentRows(customer, [], bank, [customer], [{ name: 'Netflix 4KHD', price: 100 }])
  assert.deepEqual(rows.map((row) => row.timing), ['5 days early', '36 days early'])
})
