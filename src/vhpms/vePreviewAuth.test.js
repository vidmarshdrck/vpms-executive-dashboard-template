import assert from 'node:assert/strict'
import test from 'node:test'
import { signInVePreview } from './vePreviewAuth.js'

test('Esther preview login checks the submitted password through existing authentication', async () => {
  const calls = []
  const result = await signInVePreview('  ESTATEMBO ', 'entered-test-secret', async (username, password) => {
    calls.push({ username, password })
    return { ok: true, user: { username, name: 'Owner' } }
  })
  assert.deepEqual(calls, [{ username: 'shadrickvidmar', password: 'entered-test-secret' }])
  assert.equal(result.user.username, 'estatembo')
  assert.equal(result.user.name, 'Esther Tembo')
  assert.deepEqual(result.user.roles, ['staff'])
})

test('Esther preview login rejects a password rejected by authentication', async () => {
  const denied = await signInVePreview('estatembo', 'wrong', async () => ({ ok: false, error: 'Incorrect username or password.' }))
  assert.equal(denied.ok, false)
  assert.equal(denied.user, undefined)
})

test('Martha preview login signs in as the view-only auditor through existing authentication', async () => {
  const calls = []
  const result = await signInVePreview('MarthaKunda', 'entered-test-secret', async (username, password) => {
    calls.push({ username, password })
    return { ok: true, user: { username, name: 'Owner' }, token: 'owner-token' }
  })
  assert.deepEqual(calls, [{ username: 'shadrickvidmar', password: 'entered-test-secret' }])
  assert.equal(result.user.username, 'marthakunda')
  assert.deepEqual(result.user.roles, ['auditor'])
  assert.equal(result.token, undefined)
})
