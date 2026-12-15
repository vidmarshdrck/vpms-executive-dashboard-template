import test from 'node:test'
import assert from 'node:assert/strict'
import { availableFamilySlots, changePreviewFamilyMember, disconnectPreviewCustomer, sameProductDestinations } from './veFamilyMembership.js'

const families = [
  { fid: 1, product: 'Netflix', slots_total: 3, slots_taken: 1, slot_1: 'C1' },
  { fid: 2, product: 'Netflix', slots_total: 3, slots_taken: 1, slot_1: 'C2' },
  { fid: 3, product: 'Spotify', slots_total: 3, slots_taken: 0 },
  { fid: 4, product: 'Netflix', slots_total: 1, slots_taken: 1, slot_1: 'C3' },
]

test('transfer options include only same-product accounts with an open slot', () => {
  assert.deepEqual(availableFamilySlots(families[1]), [2, 3])
  assert.deepEqual(sameProductDestinations(families, families[0], 'C1').map((row) => row.fid), [2])
})

test('moving a customer updates both accounts and keeps them connected', () => {
  const result = changePreviewFamilyMember(families, [{ cid: 'C1', status: 'CONNECTED' }], 1, 1, 'C1', 2)
  assert.equal(result.targetSlot, 2)
  assert.equal(result.familyAccounts[0].slot_1, null)
  assert.equal(result.familyAccounts[0].slots_taken, 0)
  assert.equal(result.familyAccounts[1].slot_2, 'C1')
  assert.equal(result.familyAccounts[1].slots_taken, 2)
  assert.equal(result.customers[0].status, 'CONNECTED')
  assert.equal(families[0].slot_1, 'C1')
})

test('a transfer uses the selected free slot and rejects an occupied slot', () => {
  const result = changePreviewFamilyMember(families, [{ cid: 'C1', status: 'CONNECTED' }], 1, 1, 'C1', 2, 3)
  assert.equal(result.targetSlot, 3)
  assert.equal(result.familyAccounts[1].slot_3, 'C1')
  assert.throws(() => changePreviewFamilyMember(families, [], 1, 1, 'C1', 2, 1), /available destination slot/)
})

test('removing a member clears only the selected family and retains other subscriptions', () => {
  const withCombo = families.map((row) => row.fid === 3 ? { ...row, slot_1: 'C1', slots_taken: 1 } : row)
  const result = changePreviewFamilyMember(withCombo, [{ cid: 'C1', name: 'Amara', status: 'CONNECTED' }], 1, 1, 'C1')
  assert.equal(result.familyAccounts[0].slot_1, null)
  assert.equal(result.familyAccounts[2].slot_1, 'C1')
  assert.equal(result.customers[0].name, 'Amara')
  assert.equal(result.customers[0].status, 'CONNECTED')
  assert.throws(() => changePreviewFamilyMember(families, [], 1, 1, 'C1', 3), /same product/)
  assert.throws(() => changePreviewFamilyMember(families, [], 1, 1, 'C1', 4), /available account/)
})

test('disconnecting from Customers also frees every product slot', () => {
  const withCombo = families.map((row) => row.fid === 3 ? { ...row, slot_1: 'C1', slots_taken: 1 } : row)
  const result = disconnectPreviewCustomer(withCombo, [{ cid: 'C1', status: 'CONNECTED' }], 'C1')
  assert.equal(result.familyAccounts[0].slots_taken, 0)
  assert.equal(result.familyAccounts[2].slots_taken, 0)
  assert.equal(result.customers[0].status, 'DISCONNECTED')
})
