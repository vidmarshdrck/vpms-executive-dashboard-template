import assert from 'node:assert/strict'
import test from 'node:test'
import { veProductName } from './veProductName.js'

test('Netflix names display with the database spelling', () => {
  for (const name of ['Netflix', 'Netflix 4KHD', 'Netflix 4K HD']) assert.equal(veProductName(name), 'Netflix 4KHD')
  assert.equal(veProductName('Spotify'), 'Spotify')
})
