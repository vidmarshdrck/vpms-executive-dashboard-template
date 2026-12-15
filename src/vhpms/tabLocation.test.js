import assert from 'node:assert/strict'
import test from 'node:test'
import { readTabIndex, saveTabIndex } from './tabLocation.js'

test('restores Funds after a refresh and keeps business tabs separate', () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  saveTabIndex('vhpms-ve-tab', 3, storage)
  saveTabIndex('vhpms-business-vai-tab', 2, storage)
  assert.equal(readTabIndex('vhpms-ve-tab', 7, storage), 3)
  assert.equal(readTabIndex('vhpms-business-vai-tab', 4, storage), 2)
  assert.equal(readTabIndex('vhpms-business-rez-tab', 4, storage), 0)
})

test('ignores missing, invalid, and unavailable tab storage', () => {
  const storage = { getItem: () => '99' }
  assert.equal(readTabIndex('tab', 7, storage), 0)
  assert.equal(readTabIndex('tab', 7, { getItem: () => '1.5' }), 0)
  assert.equal(readTabIndex('tab', 7, { getItem: () => null }), 0)
  assert.equal(readTabIndex('tab', 7, { getItem: () => { throw new Error('blocked') } }), 0)
})
