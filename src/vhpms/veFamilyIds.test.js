import test from 'node:test'
import assert from 'node:assert/strict'
import { familyDisplayId } from './veFamilyIds.js'

test('different product families keep distinct F IDs even under one owner', () => {
  assert.equal(familyDisplayId(301), 'F301')
  assert.equal(familyDisplayId(302), 'F302')
  assert.equal(familyDisplayId(7), 'F007')
  assert.equal(familyDisplayId(''), '—')
})
