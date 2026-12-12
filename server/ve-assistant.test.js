import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { createAssistantHandler, validateProposal } from './ve-assistant.js'

const context = { customers: [{ id: 'V001', name: 'A Person' }], accounts: [{ id: 'mtn', name: 'MTN', currency: 'ZMW' }], products: [{ name: 'Netflix 4KHD' }] }

test('Barnabas accepts only supported changes for known customers', () => {
  assert.deepEqual(validateProposal({ type: 'customer_update', customer_id: 'V001', changes: { phone: '+260971234567' } }, context), { type: 'customer_update', customer_id: 'V001', changes: { phone: '+260971234567' } })
  assert.throws(() => validateProposal({ type: 'customer_update', customer_id: 'V999', changes: { phone: 'x' } }, context), /unknown_customer/)
  assert.throws(() => validateProposal({ type: 'customer_update', customer_id: 'V001', changes: { status: 'CONNECTED' } }, context), /invalid_changes/)
  assert.throws(() => validateProposal({ type: 'transaction_create', values: { direction: 'income', account_id: 'other', amount: 200, reference: 'R1', occurred_at: '2026-12-12T10:00', category: 'Netflix 4KHD', months_paid: 2 } }, context), /invalid_transaction/)
})

test('assistant endpoint rejects unsigned requests and returns a review proposal', async () => {
  let interpreted = 0
  const handler = createAssistantHandler({
    authenticate: async (token) => token === 'valid',
    interpret: async () => { interpreted++; return { type: 'customer_update', customer_id: 'V001', changes: { phone: '+260971234567' } } },
  })
  async function call(token) {
    const request = Readable.from([Buffer.from(JSON.stringify({ message: 'Fix the phone', context }))])
    request.url = '/api/propose'; request.method = 'POST'; request.headers = token ? { authorization: `Bearer ${token}` } : {}
    const response = { writeHead(status) { this.status = status }, end(body) { this.body = JSON.parse(body) } }
    await handler(request, response)
    return response
  }
  assert.equal((await call()).status, 401)
  assert.equal(interpreted, 0)
  const authorized = await call('valid')
  assert.equal(authorized.status, 200, JSON.stringify(authorized.body))
  assert.equal(authorized.body.proposal.changes.phone, '+260971234567')
  assert.equal(interpreted, 1)
})
