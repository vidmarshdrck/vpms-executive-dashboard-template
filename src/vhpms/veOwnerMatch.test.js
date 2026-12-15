import test from 'node:test'
import assert from 'node:assert/strict'
import { findOwnerByNameOrEmail } from './veOwnerMatch.js'

test('an existing owner is reused for a second product by matching email or name', () => {
  const owners = [{ aaid: 'FV301', name: 'Sample Owner', email: 'sample@gmail.com' }]
  assert.equal(findOwnerByNameOrEmail(owners, 'Sample Owner', 'sample@gmail.com')?.aaid, 'FV301')
  assert.equal(findOwnerByNameOrEmail(owners, 'Updated Name', 'SAMPLE@GMAIL.COM')?.aaid, 'FV301')
  assert.equal(findOwnerByNameOrEmail(owners, 'Sample Owner', '')?.aaid, 'FV301')
  assert.equal(findOwnerByNameOrEmail(owners, 'Sample Owner', 'different@gmail.com'), null)
})
