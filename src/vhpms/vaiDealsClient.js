import { createVeClient, readScopedTable } from './veData.js'
import { VAI_BUSINESS_ID, validateDeal, validatePricing } from './vaiDeals.js'

const denied = (message = 'Deals are not visible to this account.') => ({ access: 'blocked', rows: [], message })

export async function loadVaiDeals(token, env = import.meta.env, factory) {
  if (!token) return { deals: denied('Sign in to view deals.'), pricing: denied('Sign in to view pricing.'), links: [], canWrite: false }
  const client = createVeClient(env, token, factory)
  if (!client) return { deals: denied('Deals are not configured.'), pricing: denied('Pricing is not configured.'), links: [], canWrite: false }
  const permission = await client.from('vhpms_vai_deal_permissions').select('can_read,can_write')
  if (permission.error || !permission.data?.some((row) => row.can_read)) {
    const message = permission.error ? 'Deal permissions could not be verified.' : 'Deals are not visible to this account.'
    return { deals: denied(message), pricing: denied(message), links: [], canWrite: false }
  }
  const [deals, pricing, linksResult] = await Promise.all([
    readScopedTable(client, 'public', 'vhpms_vai_deals', '*', 'created_at'),
    readScopedTable(client, 'public', 'vhpms_vai_pricing_settings', '*', 'tier'),
    client.rpc('vhpms_vai_deal_links'),
  ])
  return { deals, pricing, links: linksResult.error ? [] : linksResult.data || [], linksAccess: linksResult.error ? 'blocked' : 'ok', canWrite: permission.data.some((row) => row.can_write) }
}

function writeClient(token, env, factory) {
  const client = createVeClient(env, token, factory)
  if (!client) throw new Error('Sign in before saving a deal.')
  return client
}

export async function saveVaiDeal(token, input, { id = null, links = {}, env = import.meta.env, factory } = {}) {
  const client = writeClient(token, env, factory)
  const row = validateDeal(input, links)
  const query = id
    ? client.from('vhpms_vai_deals').update(row).eq('id', id).eq('business_id', VAI_BUSINESS_ID)
    : client.from('vhpms_vai_deals').insert(row)
  const result = await query.select('*').single()
  if (result.error) throw new Error(`Could not save deal: ${result.error.message}`)
  if (!result.data || result.data.business_id !== VAI_BUSINESS_ID) throw new Error('The deal was not returned from the VAI workspace.')
  return result.data
}

export async function saveVaiPricing(token, input, { env = import.meta.env, factory } = {}) {
  const client = writeClient(token, env, factory)
  const row = validatePricing(input)
  const result = await client.from('vhpms_vai_pricing_settings').upsert({ ...row, business_id: VAI_BUSINESS_ID }, { onConflict: 'business_id,tier' }).select('*').single()
  if (result.error) throw new Error(`Could not save pricing: ${result.error.message}`)
  if (!result.data || result.data.business_id !== VAI_BUSINESS_ID) throw new Error('The pricing change was not returned from VAI.')
  return result.data
}
