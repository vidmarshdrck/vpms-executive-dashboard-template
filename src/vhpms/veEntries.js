import { createVeClient } from './veData.js'

export const VE_ENTRY_KINDS = ['customer', 'family', 'fund', 'account', 'budget', 'post']
export const MEDIA_BUCKET = 've-dashboard-media'

export function validateEntry(kind, payload, file = null) {
  if (!VE_ENTRY_KINDS.includes(kind)) return 'Unknown VE record type.'
  const required = {
    customer: ['name'], family: ['owner', 'product'], fund: ['occurred_at', 'amount', 'direction'],
    account: ['label', 'currency'], budget: ['category', 'planned_amount', 'scheduled_on'],
    post: ['channel', 'scheduled_at', 'format'],
  }
  for (const field of required[kind]) if (!String(payload[field] ?? '').trim()) return `${field.replaceAll('_', ' ')} is required.`
  if (['fund', 'budget'].includes(kind) && !(Number(payload.amount ?? payload.planned_amount) > 0)) return 'Enter an amount greater than zero.'
  if (kind === 'fund' && payload.direction === 'transfer' && !payload.to_account_id) return 'Choose a destination account.'
  if (kind === 'fund' && payload.direction === 'transfer' && payload.from_currency !== payload.to_currency && !(payload.from_currency === 'ZMW' && payload.to_currency === 'USD')) return 'Only ZMW to USD transfers can use currency conversion.'
  if (kind === 'fund' && payload.direction === 'transfer' && payload.from_currency === 'ZMW' && payload.to_currency === 'USD') {
    if (!(Number(payload.fx_rate) > 0) || !payload.rate_quoted_at || String(payload.rate_quoted_at).slice(0, 10) !== String(payload.occurred_at).slice(0, 10)) return 'Record the First Capital Bank USD sell rate and quote time on the transaction date.'
  }
  if (kind === 'post' && ['Story', 'Reel'].includes(payload.format) && !file) return 'Attach a photo or video for a story or reel.'
  if (kind === 'post' && file && (!['image/jpeg','image/png','image/webp','video/mp4','video/quicktime'].includes(file.type) || file.size > 104857600)) return 'Choose a JPG, PNG, WebP, MP4 or MOV file up to 100 MB.'
  return ''
}

export function transferUsd(amountZmw, sellRate) {
  const amount = Number(amountZmw)
  const rate = Number(sellRate)
  return amount > 0 && rate > 0 ? Math.round(amount / rate * 100) / 100 : null
}

export function compareBudgets(entries, expenses, category) {
  const budgets = (entries || []).filter((entry) => entry.kind === 'budget' && (!category || entry.payload.category === category))
  return budgets.map((entry) => {
    const item = entry.payload
    const month = String(item.scheduled_on || '').slice(0, 7)
    const actual = (expenses || []).filter((expense) => expense.date?.startsWith(month) && expense.category?.toLowerCase() === item.category?.toLowerCase()).reduce((sum, row) => sum + Number(row.amount || 0), 0)
    return { ...entry, planned: Number(item.planned_amount) || 0, actual }
  })
}

export async function loadVeEntries(token, env = import.meta.env) {
  const client = createVeClient(env, token)
  if (!client) return { entries: [], error: 'Sign in to manage VE records.' }
  const result = await client.from('ve_dashboard_entries').select('id,kind,payload,media_path,created_at').order('created_at', { ascending: false }).limit(1000)
  if (result.error) return { entries: [], error: `VE records are unavailable: ${result.error.message}` }
  return { entries: result.data || [], error: '' }
}

export async function saveVeEntry(token, kind, payload, file = null, env = import.meta.env) {
  const problem = validateEntry(kind, payload, file)
  if (problem) throw new Error(problem)
  const client = createVeClient(env, token)
  if (!client) throw new Error('Sign in to save VE records.')
  let mediaPath = null
  if (file) {
    mediaPath = `${crypto.randomUUID()}-${file.name.replace(/[^a-z0-9._-]/gi, '_')}`
    const uploaded = await client.storage.from(MEDIA_BUCKET).upload(mediaPath, file, { contentType: file.type, upsert: false })
    if (uploaded.error) throw new Error(`Media upload failed: ${uploaded.error.message}`)
  }
  const saved = await client.from('ve_dashboard_entries').insert({ kind, payload, media_path: mediaPath }).select('id,kind,payload,media_path,created_at').single()
  if (saved.error) {
    if (mediaPath) await client.storage.from(MEDIA_BUCKET).remove([mediaPath])
    throw new Error(`Could not save VE record: ${saved.error.message}`)
  }
  return saved.data
}

export async function mediaPreviewUrl(token, path, env = import.meta.env) {
  const client = createVeClient(env, token)
  if (!client || !path) return ''
  const result = await client.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600)
  return result.error ? '' : result.data?.signedUrl || ''
}
