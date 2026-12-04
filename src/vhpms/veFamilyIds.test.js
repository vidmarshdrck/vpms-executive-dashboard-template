import test from 'node:test'
import assert from 'node:assert/strict'
import { familyDisplayId } from './veFamilyIds.js'

test('different product families keep distinct FV IDs even under one owner', () => {
  assert.equal(familyDisplayId(301), 'FV301')
  assert.equal(familyDisplayId(302), 'FV302')
  assert.equal(familyDisplayId(7), 'FV007')
  assert.equal(familyDisplayId(''), '—')
})
