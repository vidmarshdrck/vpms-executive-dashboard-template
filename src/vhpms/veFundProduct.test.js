import test from 'node:test'
import assert from 'node:assert/strict'
import { fundProduct, matchedFundAccount } from './veFundProduct.js'

const products = [{ name: 'Netflix 4K HD' }, { name: 'Spotify' }]

test('fund product uses recorded order or exact transaction evidence only', () => {
  const orders = [{ reference: 'T-1', date: '2026-12-02', category: 'Netflix 4K HD', familyAccountId: '9' }]
  assert.equal(fundProduct({ source: 'Bank', reference: 'T-1', date: '2026-12-02', familyAccountId: '9' }, orders, products), 'Netflix 4K HD')
  assert.equal(fundProduct({ source: 'Bank', reference: 'T-1', date: '2026-12-02', familyAccountId: '10' }, orders, products), 'Unassigned product')
})

test('an unassigned order can show its uniquely matched bank account without writing a link', () => {
  const row = { reference: 'TX-300', date: '2026-12-02', direction: 'in' }
  const banks = [{ reference: 'TX-300', date: '2026-12-02', amount: 300, accountId: 'mtn' }]
  assert.equal(matchedFundAccount(row, banks, [{ id: 'mtn', label: 'MTN' }]), 'MTN · matched ID')
  assert.equal(matchedFundAccount(row, [...banks, { ...banks[0], accountId: 'airtel' }], [{ id: 'mtn', label: 'MTN' }]), '')
})
