import test from 'node:test'
import assert from 'node:assert/strict'
import { accountLeaders, accountPerformance, ltvCacStatus, observedRevenueLtv, transactionAssociation } from './veDashboardMetrics.js'

test('account rankings keep currencies separate and use only selected transactions', () => {
  const rows = accountPerformance([
    { id: 'a', currency: 'ZMW', balance: 100 },
    { id: 'b', currency: 'ZMW', balance: 80 },
    { id: 'c', currency: 'USD', balance: 1000 },
  ], [
    { accountId: 'a', date: '2026-11-10', amount: 20 },
    { accountId: 'a', date: '2026-11-12', amount: -5 },
    { accountId: 'a', date: '2026-11-12', amount: -200, category: 'internal_transfer_out', transferGroup: 'group-1' },
    { accountId: 'b', date: '2026-11-12', amount: 30 },
    { accountId: 'c', date: '2026-11-12', amount: 900 },
    { accountId: 'a', date: '2026-10-12', amount: 999 },
  ], '2026-11-01', '2026-11-30')
  const zmw = accountLeaders(rows, 'ZMW')
  assert.equal(zmw.active.id, 'a')
  assert.equal(zmw.income.id, 'b')
  assert.equal(zmw.expenses.id, 'a')
  assert.equal(zmw.expenses.expenses, 5)
  assert.equal(zmw.cash.id, 'a')
  assert.equal(accountLeaders(rows, 'USD').cash.id, 'c')
})

test('LTV uses observed payments per paying customer and checks the 3x rule', () => {
  assert.equal(observedRevenueLtv([{ cid: 'a', amount: 100 }, { cid: 'a', amount: 50 }, { cid: 'b', amount: 30 }, { cid: '', amount: 500 }]), 90)
  assert.equal(ltvCacStatus(90, 30), 'meets-target')
  assert.equal(ltvCacStatus(89, 30), 'below-target')
  assert.equal(ltvCacStatus(null, 30), 'insufficient-data')
})

test('transaction links describe current slots without claiming a historical allocation', () => {
  const families = [{ id: '7', members: [{ cid: 'C1', slot: 2 }] }]
  assert.equal(transactionAssociation({ cid: 'C1' }, families), 'Current family FV007 · slot 2')
  assert.equal(transactionAssociation({ familyAccountId: '7' }, families), 'Family FV007 · slot not recorded')
  assert.equal(transactionAssociation({ familyAccountId: '7', slot: 2 }, families), 'Family FV007 · slot 2')
  assert.equal(transactionAssociation({ cid: 'C2' }, families), 'No current slot')
})
