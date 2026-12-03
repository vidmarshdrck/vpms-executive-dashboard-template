import { createVeClient } from './veData.js'

const MEDIA_BUCKET = 've-post-media'
const MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'])

function clientFor(token, env = import.meta.env) {
  const client = createVeClient(env, token)
  if (!client) throw new Error('Sign in to save VE records.')
  return client
}

function required(value, label) {
  const text = String(value ?? '').trim()
  if (!text) throw new Error(`${label} is required.`)
  return text
}

function positive(value, label) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${label} must be greater than zero.`)
  return number
}

function isoTime(value, label) {
  const date = new Date(required(value, label))
  if (Number.isNaN(date.getTime())) throw new Error(`${label} is invalid.`)
  return date.toISOString()
}

async function insert(client, table, row) {
  const result = await client.from(table).insert(row).select().single()
  if (result.error) throw new Error(`Could not save ${table}: ${result.error.message}`)
  return result.data
}

export function transferUsd(amountZmw, sellRate) {
  const amount = Number(amountZmw)
  const rate = Number(sellRate)
  return amount > 0 && rate > 0 ? Math.round(amount / rate * 100) / 100 : null
}

export function fundRows(input, accounts) {
  const account = (accounts || []).find((row) => String(row.id) === String(input.account_id))
  if (!account) throw new Error('Choose an existing source fund account.')
  const amount = positive(input.amount, 'Amount')
  const at = isoTime(input.occurred_at, 'Transaction time')
  const family = String(input.family_account_id || '').trim() || null
  const slot = input.slot_no ? Number(input.slot_no) : null
  if (slot != null && (!family || !Number.isInteger(slot) || slot < 1 || slot > 5)) throw new Error('Choose a family account and a slot from 1 to 5.')
  const reference = required(input.reference || input.description, 'Transaction ID')
  const base = { txn_date: String(input.occurred_at).slice(0, 10), txn_at: at, description: reference, reference, family_account_id: family, slot_no: slot }
  const direction = required(input.direction, 'Flow')
  if (direction !== 'transfer') {
    if (!['income', 'expense'].includes(direction)) throw new Error('Choose income, expense, or transfer.')
    const months = direction === 'income' ? Number(input.months_paid || 1) : null
    if (direction === 'income' && (!Number.isInteger(months) || months < 1 || months > 36)) throw new Error('Months paid must be from 1 to 36.')
    return [{ ...base, account_id: account.id, amount: direction === 'income' ? amount : -amount, category: required(input.category, 'Category'), months_paid: months }]
  }
  const destination = (accounts || []).find((row) => String(row.id) === String(input.to_account_id))
  if (!destination || String(destination.id) === String(account.id)) throw new Error('Choose a different destination account.')
  let received = amount
  let quote = {}
  if (account.currency !== destination.currency) {
    if (account.currency !== 'ZMW' || destination.currency !== 'USD') throw new Error('Only ZMW to USD transfers can use currency conversion.')
    const rate = positive(input.fx_rate, 'First Capital Bank USD sell rate')
    const quotedAt = isoTime(input.fx_quoted_at, 'FCB quote time')
    if (String(input.fx_quoted_at).slice(0, 10) !== String(input.occurred_at).slice(0, 10)) throw new Error('The FCB quote must be from the transaction date.')
    received = transferUsd(amount, rate)
    quote = { fx_rate: rate, fx_quoted_at: quotedAt, fx_source: 'First Capital Bank Zambia · USD sell', fx_evidence: required(input.fx_evidence, 'FCB quote or receipt reference') }
  }
  const group = crypto.randomUUID()
  return [
    { ...base, account_id: account.id, amount: -amount, category: 'internal_transfer_out', transfer_group: group, ...quote },
    { ...base, account_id: destination.id, amount: received, category: 'transfer_in', transfer_group: group, orig_amount_usd: destination.currency === 'USD' ? received : null, ...quote },
  ]
}

export async function addCustomer(token, input, env) {
  return insert(clientFor(token, env), 'customers', {
    cid: crypto.randomUUID(), name: required(input.name, 'Name'), nickname: String(input.nickname || '').trim() || null, phone: String(input.phone || '').trim() || null, email: String(input.email || '').trim() || null,
    products: Array.isArray(input.products) ? input.products : input.product ? [String(input.product)] : [], status: String(input.status || 'CONNECTED'),
    due_date: input.due_date || null,
  })
}

export async function addFamilyAccount(token, input, env) {
  const slots = Number(input.slots_total)
  if (!Number.isInteger(slots) || slots < 1 || slots > 5) throw new Error('Slots must be a whole number from 1 to 5.')
  const client = clientFor(token, env)
  const ownerName = required(input.owner_name, 'Account owner name')
  const existing = await client.from('account_agents').select('aaid,name')
  if (existing.error) throw new Error(`Could not look up account owners: ${existing.error.message}`)
  const match = (existing.data || []).find((row) => String(row.name || '').trim().toLocaleLowerCase() === ownerName.toLocaleLowerCase())
  let ownerId = match?.aaid || ''
  if (!ownerId) {
    const used = new Set((existing.data || []).map((row) => String(row.aaid || '').toUpperCase()))
    const number = Array.from({ length: 900 }, (_, offset) => 999 - offset).find((candidate) => !used.has(`FV${candidate}`))
    if (!number) throw new Error('All three digit family owner IDs are already in use.')
    ownerId = `FV${number}`
    await insert(client, 'account_agents', { aaid: ownerId, name: ownerName, email: String(input.email || '').trim() || null, phone: String(input.owner_phone || '').trim() || null })
  }
  return insert(client, 'family_accounts', {
    aaid: ownerId, product: required(input.product, 'Product'), due_date: input.due_date || null,
    email: String(input.email || '').trim() || null, owner_phone: String(input.owner_phone || '').trim() || null,
    paid_status: 'Unpaid', slots_total: slots, slots_taken: 0,
  })
}

export async function updateFamilyAccount(token, id, input, env) {
  const slots = Number(input.slots_total)
  if (!Number.isInteger(slots) || slots < 1 || slots > 5) throw new Error('Slots must be a whole number from 1 to 5.')
  if (input.aaid && input.owner_name) {
    const contact = { email: String(input.email || '').trim() || null, owner_phone: String(input.owner_phone || '').trim() || null }
    await updateOne(token, 'account_agents', 'aaid', input.aaid, { name: required(input.owner_name, 'Account owner name'), email: contact.email, phone: contact.owner_phone }, env)
    const result = await clientFor(token, env).from('family_accounts').update(contact).eq('aaid', input.aaid).select('fid')
    if (result.error) throw new Error(`Could not update owner contact details: ${result.error.message}`)
  }
  return updateOne(token, 'family_accounts', 'fid', id, {
    product: required(input.product, 'Product'), due_date: input.due_date || null,
    email: String(input.email || '').trim() || null, owner_phone: String(input.owner_phone || '').trim() || null,
    slots_total: slots,
  }, env)
}

export async function addFundTransaction(token, input, accounts, env) {
  const rows = fundRows(input, accounts)
  const result = await clientFor(token, env).from('ve_bank_transactions').insert(rows).select('id')
  if (result.error) throw new Error(`Could not save transaction: ${result.error.message}`)
  return result.data
}

export async function updateFundTransaction(token, id, input, accounts, env) {
  const rows = fundRows(input, accounts)
  const result = await clientFor(token, env).rpc('ve_replace_bank_movement', { p_id: Number(id), p_rows: rows })
  if (result.error) throw new Error(`Could not update transaction: ${result.error.message}`)
  return result.data
}

export async function updateSourceTransaction(token, source, id, input, accounts, env) {
  const expected = source === 'Order' ? 'income' : source === 'Expense' ? 'expense' : ''
  if (!expected || input.direction !== expected) throw new Error('The flow of an order or expense is set by its original record.')
  const [row] = fundRows(input, accounts)
  if (accounts.find((account) => String(account.id) === String(row.account_id))?.currency !== 'ZMW') throw new Error('Order and expense amounts are recorded in ZMW. Choose a ZMW account.')
  const common = {
    date: row.txn_date, txn_at: row.txn_at, amount: Math.abs(row.amount),
    fund_account_id: row.account_id, transaction_id: row.reference,
    family_account_id: row.family_account_id, slot_no: row.slot_no,
  }
  if (source === 'Order') return updateOne(token, 'orders', 'oid', id, { ...common, product: row.category, months: row.months_paid }, env)
  return updateOne(token, 'expenses', 'id', id, { ...common, category: row.category }, env)
}

export async function loadBudgets(token, env) {
  const result = await clientFor(token, env).from('ve_budgets').select('id,month,category,actual_source,planned_zmw').order('month', { ascending: false })
  if (result.error) throw new Error(`Could not load budgets: ${result.error.message}`)
  return result.data || []
}

export async function addBudget(token, input, env) {
  return insert(clientFor(token, env), 've_budgets', {
    month: `${required(input.month, 'Month').slice(0, 7)}-01`,
    category: required(input.category, 'Category'), actual_source: required(input.actual_source, 'Spending source'),
    planned_zmw: positive(input.planned_zmw, 'Budget amount'),
  })
}

export async function addPlannedPost(token, input, file, env) {
  const format = required(input.post_format, 'Format')
  if (!['Story', 'Reel', 'Post'].includes(format)) throw new Error('Choose Story, Reel, or Post.')
  if (['Story', 'Reel'].includes(format) && !file) throw new Error('Attach a photo or video for a story or reel.')
  if (file && (!MEDIA_TYPES.has(file.type) || file.size > 104857600)) throw new Error('Attach a JPG, PNG, WebP, MP4 or MOV file up to 100 MB.')
  const client = clientFor(token, env)
  const scheduledAt = isoTime(input.scheduled_at, 'Scheduled time')
  let path = null
  if (file) {
    const userResult = await client.auth.getUser()
    const userId = userResult.data?.user?.id
    if (userResult.error || !userId) throw new Error('Your sign-in session could not be verified for media upload.')
    path = `${userId}/${crypto.randomUUID()}-${file.name.replace(/[^a-z0-9._-]/gi, '_')}`
    const uploaded = await client.storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
    if (uploaded.error) throw new Error(`Could not upload media: ${uploaded.error.message}`)
  }
  try {
    return await insert(client, 'marketing', {
      date: String(input.scheduled_at).slice(0, 10), scheduled_at: scheduledAt, channel: required(input.channel, 'Channel'),
      campaign: required(input.campaign, 'Campaign'), hook_used: String(input.caption || '').trim(),
      post_format: format, publication_status: 'planned', media_path: path,
    })
  } catch (error) {
    if (path) await client.storage.from(MEDIA_BUCKET).remove([path])
    throw error
  }
}

export async function signedPostMediaUrl(token, path, env) {
  if (!path) return ''
  const result = await clientFor(token, env).storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600)
  return result.error ? '' : result.data?.signedUrl || ''
}

async function updateOne(token, table, key, id, changes, env, schema = 'public') {
  const client = clientFor(token, env)
  const source = schema === 'public' ? client.from(table) : client.schema(schema).from(table)
  const result = await source.update(changes).eq(key, id).select().single()
  if (result.error) throw new Error(`Could not update ${table}: ${result.error.message}`)
  return result.data
}

export function updateCustomerStatus(token, id, status, env) {
  if (!['CONNECTED', 'DISCONNECTED'].includes(status)) throw new Error('Choose Connected or Disconnected.')
  return updateOne(token, 'customers', 'cid', id, { status }, env)
}

export async function addCustomerProduct(token, id, product, env) {
  const client = clientFor(token, env)
  const name = required(product, 'Product')
  const current = await client.from('customers').select('products').eq('cid', id).single()
  if (current.error) throw new Error(`Could not load customer products: ${current.error.message}`)
  const products = Array.isArray(current.data?.products) ? current.data.products : String(current.data?.products || '').split(',').map((item) => item.trim()).filter(Boolean)
  if (products.some((item) => item.toLowerCase() === name.toLowerCase())) throw new Error('This product is already listed for the customer.')
  return updateOne(token, 'customers', 'cid', id, { products: [...products, name] }, env)
}

export function updateCustomerProducts(token, id, products, env) {
  if (!Array.isArray(products)) throw new Error('Choose products to save.')
  return updateOne(token, 'customers', 'cid', id, { products: [...new Set(products.map((item) => required(item, 'Product')))] }, env)
}

export function updateCustomerWhatsApp(token, id, link, phone, env) {
  const url = new URL(required(link, 'WhatsApp link'))
  if (!['wa.me', 'wa.link', 'api.whatsapp.com', 'chat.whatsapp.com'].includes(url.hostname)) throw new Error('Enter a WhatsApp link.')
  return updateOne(token, 'customers', 'cid', id, { whatsapp_link: url.href, phone: String(phone || '').trim() || null }, env)
}

export function updateFamilyWhatsApp(token, id, link, phone, env) {
  const url = new URL(required(link, 'WhatsApp link'))
  if (!['wa.me', 'wa.link', 'api.whatsapp.com', 'chat.whatsapp.com'].includes(url.hostname)) throw new Error('Enter a WhatsApp link.')
  return updateOne(token, 'family_accounts', 'fid', id, { whatsapp_link: url.href, owner_phone: String(phone || '').trim() || null }, env)
}

export function updateFamilyPaid(token, id, paid, env) {
  if (!['Paid', 'Unpaid'].includes(paid)) throw new Error('Choose Paid or Unpaid.')
  return updateOne(token, 'family_accounts', 'fid', id, { paid_status: paid }, env)
}

export function updateFamilyActivity(token, id, activity, env) {
  if (!['Active', 'Inactive'].includes(activity)) throw new Error('Choose Active or Inactive.')
  return updateOne(token, 'family_accounts', 'fid', id, { activity_status: activity }, env)
}

export function updateProductActive(token, id, active, env) {
  if (typeof active !== 'boolean') throw new Error('Choose Active or Disabled.')
  return updateOne(token, 'products', 'id', id, { is_active: active }, env, 've')
}

export async function saveProduct(token, input, id = '', env) {
  const slots = Number(input.slots_per_account || 5)
  if (!Number.isInteger(slots) || slots < 1 || slots > 5) throw new Error('Slots must be from 1 to 5.')
  const price = String(input.price_zmw || '').trim() ? positive(input.price_zmw, 'Price') : null
  const row = { name: required(input.name, 'Plan name'), category: required(input.category, 'Category'), is_shared_plan: input.is_shared_plan === true || input.is_shared_plan === 'true' || input.is_shared_plan === 'on', slots_per_account: slots, price_zmw: price, is_active: input.is_active !== 'false' }
  const client = clientFor(token, env).schema('ve').from('products')
  const result = id ? await client.update(row).eq('id', id).select().single() : await client.insert(row).select().single()
  if (result.error) throw new Error(`Could not save plan: ${result.error.message}`)
  return result.data
}

export function updateFundDetails(token, id, input, env) {
  const slot = input.slot_no ? Number(input.slot_no) : null
  const family = String(input.family_account_id || '').trim() || null
  if (slot != null && (!family || !Number.isInteger(slot) || slot < 1 || slot > 5)) throw new Error('Choose a family account and a slot from 1 to 5.')
  return updateOne(token, 've_bank_transactions', 'id', id, {
    description: required(input.description, 'Description'),
    category: required(input.category, 'Category'),
    reference: String(input.reference || '').trim() || null,
    family_account_id: family,
    slot_no: slot,
  }, env)
}
