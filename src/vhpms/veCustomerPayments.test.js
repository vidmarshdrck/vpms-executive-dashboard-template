import test from 'node:test'
import assert from 'node:assert/strict'
import { matchCustomerPayment, matchPlanExpense } from './veCustomerPayments.js'

const rows = [
  { id: '17', reference: 'TX-17', date: '2026-01-31', amount: 200, category: 'Subscriptions', monthsPaid: 2 },
  { id: '18', reference: 'TX-18', date: '2026-02-01', amount: -50, category: 'Netflix' },
  { id: '19', reference: 'TX-19', date: '2026-02-01', amount: 50, category: 'transfer_in' },
]

test('customer payment links only a unique incoming fund transaction and derives renewal date', () => {
  assert.deepEqual(matchCustomerPayment('tx-17', rows), { id: '17', reference: 'TX-17', date: '2026-01-31', amount: 200, dueDate: '2026-03-31' })
  assert.throws(() => matchCustomerPayment('missing', rows), /No fund transaction/)
  assert.throws(() => matchCustomerPayment('TX-18', rows), /income transaction/)
  assert.throws(() => matchCustomerPayment('TX-19', rows), /income transaction/)
  assert.throws(() => matchCustomerPayment('TX-17', [...rows, { ...rows[0], id: '20' }]), /multiple fund entries/)
  assert.throws(() => matchCustomerPayment('TX-17', rows, [{ paymentBankTransactionId: '17' }]), /already linked/)
})

test('plan activation requires a unique expense in Funds', () => {
  assert.deepEqual(matchPlanExpense('TX-18', rows), { id: '18', reference: 'TX-18' })
  assert.throws(() => matchPlanExpense('TX-17', rows), /expense transaction/)
  assert.throws(() => matchPlanExpense('TX-19', rows), /expense transaction/)
  assert.throws(() => matchPlanExpense('TX-18', rows, [{ activationBankTransactionId: '18' }]), /already linked/)
})
