import test from 'node:test'
import assert from 'node:assert/strict'
import { memberBilling } from './veMemberBilling.js'

const customer = { id: 'C1', dueDate: 'Not dated', products: 'Netflix, Spotify', paymentBankTransactionId: '' }

test('a two-product purchase receives one K20 discount for two or four months', () => {
  for (const months of [2, 4]) {
    const orders = [
      { cid: 'C1', date: '2026-11-03', product: 'Netflix', months, amount: 280, transaction_id: 'COMBO-1' },
      { cid: 'C1', date: '2026-11-03', product: 'Spotify', months, amount: 160, transaction_id: 'COMBO-1' },
    ]
    const result = memberBilling(customer, 'Netflix', orders)
    assert.deepEqual(result.paidProducts, ['Netflix 4K HD', 'Spotify'])
    assert.equal(result.comboDiscount, 20)
    assert.equal(result.monthsPaid, months)
    assert.equal(result.dueDate, months === 2 ? '2027-01-03' : '2027-03-03')
    assert.equal(memberBilling(customer, 'Spotify', orders).comboDiscount, 20)
  }
})

test('different purchases and a one-month purchase do not get a combo discount', () => {
  const orders = [
    { cid: 'C1', date: '2026-11-03', product: 'Netflix', months: 2, amount: 280, transaction_id: 'A' },
    { cid: 'C1', date: '2026-11-03', product: 'Spotify', months: 2, amount: 160, transaction_id: 'B' },
  ]
  assert.equal(memberBilling(customer, 'Netflix', orders).comboDiscount, 0)
  orders[1].transaction_id = 'A'
  orders[1].months = 1
  assert.equal(memberBilling(customer, 'Netflix', orders).comboDiscount, 0)
})

test('a single linked bank payment for two selected products shows the same fixed discount', () => {
  const linked = { ...customer, paymentBankTransactionId: '7', paymentProducts: ['Netflix', 'Spotify'], dueDate: '2027-03-03' }
  const result = memberBilling(linked, 'Netflix', [], [{ id: 7, amount: 440, months_paid: 4 }])
  assert.equal(result.comboDiscount, 20)
  assert.equal(result.dueDate, '2027-03-03')
  assert.deepEqual(result.paidProducts, ['Netflix 4K HD', 'Spotify'])
})
