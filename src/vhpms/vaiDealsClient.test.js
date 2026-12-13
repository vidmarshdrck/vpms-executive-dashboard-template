import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVaiDeals, saveVaiDeal } from './vaiDealsClient.js'
import { VAI_BUSINESS_ID } from './vaiDeals.js'

const env = { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable' }

function fakeFactory({ permitted = true, writable = true } = {}) {
  const deals = []
  const client = {
    from(table) {
      if (table === 'vhpms_vai_deal_permissions') return { select: async () => ({ data: permitted ? [{ can_read: true, can_write: writable }] : [], error: null }) }
      if (table === 'vhpms_vai_deals') return {
        select() { return { order() { return { range: async () => ({ data: deals.map((row) => ({ ...row })), error: null }) } } } },
        insert(row) { return { select() { return { single: async () => { const saved = { ...row, id: 'deal-1', created_at: '2026-12-20', updated_at: '2026-12-20' }; deals.push(saved); return { data: saved, error: null } } } } } },
      }
      if (table === 'vhpms_vai_pricing_settings') return { select() { return { order() { return { range: async () => ({ data: [], error: null }) } } } } }
      throw new Error(`Unexpected table ${table}`)
    },
    rpc: async () => ({ data: [], error: null }),
  }
  return () => client
}

test('a denied permission read never turns into empty sales or zero revenue', async () => {
  const result = await loadVaiDeals('staff-token', env, fakeFactory({ permitted: false }))
  assert.equal(result.deals.access, 'blocked')
  assert.equal(result.deals.rows.length, 0)
  assert.equal(result.canWrite, false)
})

test('a saved deal is read again after refresh under the VAI business ID', async () => {
  const factory = fakeFactory()
  await saveVaiDeal('owner-token', { client_name: 'Example company', deal_status: 'Closed won', delivery_status: 'Building', closed_amount: 25000, currency: 'ZMW', close_date: '2026-12-20' }, { env, factory })
  const refreshed = await loadVaiDeals('owner-token', env, factory)
  assert.equal(refreshed.deals.access, 'ok')
  assert.equal(refreshed.deals.rows[0].business_id, VAI_BUSINESS_ID)
  assert.equal(refreshed.deals.rows[0].closed_amount, 25000)
})
