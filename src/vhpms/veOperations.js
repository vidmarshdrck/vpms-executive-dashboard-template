import { createVeClient } from './veData.js'
import { findOwnerByNameOrEmail } from './veOwnerMatch.js'
import { matchCustomerPayment, matchPlanExpense } from './veCustomerPayments.js'
import { nextCustomerId } from './vePreviewRules.js'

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
  const direction = required(input.direction, 'Flow')
  const family = direction === 'transfer' ? null : String(input.family_account_id || '').trim() || null
  const slot = direction === 'transfer' ? null : input.slot_no ? Number(input.slot_no) : null
  if (slot != null && (!family || !Number.isInteger(slot) || slot < 1 || slot > 5)) throw new Error('Choose a family account and a slot from 1 to 5.')
  const reference = required(input.reference || input.description, 'Transaction ID')
  const products = Array.isArray(input.products) ? input.products.filter(Boolean) : []
  const description = direction === 'income' ? String(input.payer_name || '').trim() || reference : direction === 'expense' && input.category === 'Other' ? required(input.expense_detail, 'Expense detail') : reference
  const base = { txn_date: String(input.occurred_at).slice(0, 10), txn_at: at, description, reference, customer_id: direction === 'income' ? String(input.payer_cid || '').trim() || null : null, due_at_payment: direction === 'income' && /^\d{4}-\d{2}-\d{2}$/.test(String(input.payer_due_date || '')) ? input.payer_due_date : null, family_account_id: family, slot_no: slot }
  if (direction !== 'transfer') {
    if (!['income', 'expense'].includes(direction)) throw new Error('Choose income, expense, or transfer.')
    const months = Number(input.months_paid == null || input.months_paid === '' ? 1 : input.months_paid)
    if (!Number.isInteger(months) || months < 1 || months > 36) throw new Error('Months covered must be from 1 to 36.')
    return [{ ...base, account_id: account.id, amount: direction === 'income' ? amount : -amount, category: direction === 'income' && products.length ? products.join(' + ') : required(input.category, 'Category'), months_paid: months }]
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
  const fee = Number(input.transfer_fee || 0)
  if (!Number.isFinite(fee) || fee < 0) throw new Error('Transfer fee must be zero or more.')
  const feeAccount = String(input.fee_account_id || account.id)
  if (fee > 0 && ![String(account.id), String(destination.id)].includes(feeAccount)) throw new Error('Charge the fee to a transfer account.')
  return [
    { ...base, account_id: account.id, amount: -amount, category: 'internal_transfer_out', transfer_group: group, ...quote },
    { ...base, account_id: destination.id, amount: received, category: 'transfer_in', transfer_group: group, orig_amount_usd: destination.currency === 'USD' ? received : null, ...quote },
    ...(fee > 0 ? [{ ...base, account_id: feeAccount, amount: -fee, category: 'Transaction fees', transfer_group: group }] : []),
  ]
}

export async function addCustomer(token, input, env) {
  const client = clientFor(token, env)
  const existingIds = await client.from('customers').select('cid')
  if (existingIds.error) throw new Error(`Could not read customer IDs: ${existingIds.error.message}`)
  const cid = nextCustomerId(existingIds.data || [])
  const products = Array.isArray(input.products) ? input.products.filter(Boolean) : input.product ? [String(input.product)] : []
  const paymentRequested = input.payment_status === 'PAID'
  if (paymentRequested && !products.length) throw new Error('Choose a product before linking a payment.')
  let payment = null
  if (paymentRequested) {
    const reference = required(input.transaction_id, 'Transaction ID')
    const [ledger, linked] = await Promise.all([
      client.from('ve_bank_transactions').select('id,reference,amount,category,txn_date,months_paid').ilike('reference', reference),
      client.from('customers').select('payment_bank_transaction_id').not('payment_bank_transaction_id', 'is', null),
    ])
    if (ledger.error) throw new Error(`Could not verify the fund transaction: ${ledger.error.message}`)
    if (linked.error) throw new Error(`Could not check existing customer payments: ${linked.error.message}`)
    payment = matchCustomerPayment(reference, ledger.data, linked.data)
  }
  const contact = customerContactFields(input)
  const saved = await insert(client, 'customers', {
    cid, ...contact,
    products, status: payment ? 'PAID' : 'LEAD',
    due_date: payment?.dueDate || null, date_joined: new Date().toISOString().slice(0, 10),
    payment_transaction_id: payment?.reference || null, payment_bank_transaction_id: payment?.id || null,
    payment_products: payment ? products : null,
    total_spent: payment?.amount || 0,
  })
  assertSavedContact(saved, contact)
  return saved
}

export async function addFamilyAccount(token, input, env) {
  const slots = Number(input.slots_total)
  if (!Number.isInteger(slots) || slots < 1 || slots > 5) throw new Error('Slots must be a whole number from 1 to 5.')
  const client = clientFor(token, env)
  const ownerName = required(input.owner_name, 'Account owner name')
  const existing = await client.from('account_agents').select('aaid,name,email,phone')
  if (existing.error) throw new Error(`Could not look up account owners: ${existing.error.message}`)
  const match = findOwnerByNameOrEmail(existing.data || [], ownerName, input.email)
  let ownerId = match?.aaid || ''
  if (!ownerId) {
    const used = new Set((existing.data || []).map((row) => String(row.aaid || '').toUpperCase()))
    const number = Array.from({ length: 900 }, (_, offset) => 999 - offset).find((candidate) => !used.has(`FV${candidate}`))
    if (!number) throw new Error('All three digit family owner IDs are already in use.')
    ownerId = `FV${number}`
    await insert(client, 'account_agents', { aaid: ownerId, name: ownerName, email: String(input.email || '').trim() || null, phone: String(input.owner_phone || '').trim() || null })
  }
  const duplicate = await client.from('family_accounts').select('fid').eq('aaid', ownerId).ilike('product', required(input.product, 'Product')).limit(1)
  if (duplicate.error) throw new Error(`Could not check the owner's products: ${duplicate.error.message}`)
  if (duplicate.data?.length) throw new Error('This owner already has a family account for that product.')
  return insert(client, 'family_accounts', {
    aaid: ownerId, product: required(input.product, 'Product'), due_date: input.due_date || null,
    email: String(input.email || match?.email || '').trim() || null, owner_phone: String(input.owner_phone || match?.phone || '').trim() || null,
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
  return updateOne(token, 'expenses', 'id', id, { ...common, category: row.category, months: row.months_paid }, env)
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

function customerContactFields(input) {
  return {
    name: required(input.name, 'Name'),
    nickname: String(input.nickname || '').trim() || null,
    phone: String(input.phone || '').trim() || null,
    email: String(input.email || '').trim() || null,
  }
}

function assertSavedContact(saved, requested) {
  for (const key of Object.keys(requested)) {
    if (String(saved?.[key] ?? '') !== String(requested[key] ?? '')) throw new Error(`Supabase did not return the full saved ${key}. Check the customers column and database policies.`)
  }
}

export async function updateCustomerContact(token, id, input, env) {
  const requested = customerContactFields(input)
  const saved = await updateOne(token, 'customers', 'cid', id, requested, env)
  assertSavedContact(saved, requested)
  return saved
}

export function updateCustomerStatus(token, id, status, env) {
  if (!['LEAD', 'PAID', 'CONNECTED', 'DISCONNECTED'].includes(status)) throw new Error('Choose a customer status.')
  if (status === 'DISCONNECTED') return disconnectCustomer(token, id, env)
  return updateOne(token, 'customers', 'cid', id, { status }, env)
}

export async function disconnectCustomer(token, cid, env) {
  if (!String(cid || '').trim()) throw new Error('Choose a customer to disconnect.')
  const result = await clientFor(token, env).rpc('ve_disconnect_customer', { p_cid: String(cid) })
  if (result.error) throw new Error(`Could not disconnect customer: ${result.error.message}`)
  return result.data
}

export function updateCustomerDueDate(token, id, dueDate, env) {
  const date = String(dueDate || '').trim()
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Enter a valid due date.')
  return updateOne(token, 'customers', 'cid', id, { due_date: date || null }, env)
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

export async function moveFamilyMember(token, sourceId, slot, cid, targetId = '', targetSlot = null, env) {
  if (!Number.isSafeInteger(Number(sourceId)) || !Number.isInteger(Number(slot)) || Number(slot) < 1 || Number(slot) > 5 || !String(cid || '').trim()) throw new Error('Choose a current family member to move.')
  if (targetId && (!Number.isSafeInteger(Number(targetId)) || String(targetId) === String(sourceId))) throw new Error('Choose a different family account.')
  if (targetId && (!Number.isInteger(Number(targetSlot)) || Number(targetSlot) < 1 || Number(targetSlot) > 5)) throw new Error('Choose an available destination slot.')
  const result = await clientFor(token, env).rpc(targetId ? 've_move_family_member_to_slot' : 've_remove_family_member', {
    p_source_fid: Number(sourceId), p_source_slot: Number(slot), p_cid: String(cid), p_target_fid: targetId ? Number(targetId) : null,
    ...(targetId ? { p_target_slot: Number(targetSlot) } : {}),
  })
  if (result.error) throw new Error(`Could not update family membership: ${result.error.message}`)
  return result.data
}

export function updateFamilyActivity(token, id, activity, env) {
  if (!['Active', 'Inactive'].includes(activity)) throw new Error('Choose Active or Inactive.')
  return updateOne(token, 'family_accounts', 'fid', id, { activity_status: activity, ...(activity === 'Inactive' ? { paid_status: 'Unpaid' } : {}) }, env)
}

export function updateProductActive(token, id, active, env) {
  if (typeof active !== 'boolean') throw new Error('Choose Active or Disabled.')
  return updateOne(token, 'products', 'id', id, { is_active: active }, env, 've')
}

export async function saveProduct(token, input, id = '', env) {
  const slots = Number(input.slots_per_account || 5)
  if (!Number.isInteger(slots) || slots < 1 || slots > 5) throw new Error('Slots must be from 1 to 5.')
  const months = Number(input.default_months || 2)
  if (!Number.isInteger(months) || months < 2 || months > 36) throw new Error('Minimum months must be from 2 to 36.')
  const price = positive(input.price_zmw, 'Price per month')
  const providerCostUsd = input.provider_cost_usd === '' || input.provider_cost_usd == null ? null : Number(input.provider_cost_usd)
  if (providerCostUsd != null && (!Number.isFinite(providerCostUsd) || providerCostUsd < 0)) throw new Error('Enter a valid provider USD cost.')
  const root = clientFor(token, env)
  const reference = String(input.activation_transaction_id || '').trim()
  let expense = null
  if (reference) {
    const [ledger, linked] = await Promise.all([
      root.from('ve_bank_transactions').select('id,reference,amount,category').ilike('reference', reference),
      root.schema('ve').from('products').select('id,activation_bank_transaction_id').not('activation_bank_transaction_id', 'is', null),
    ])
    if (ledger.error) throw new Error(`Could not verify the expense transaction: ${ledger.error.message}`)
    if (linked.error) throw new Error(`Could not check linked plan expenses: ${linked.error.message}`)
    expense = matchPlanExpense(reference, ledger.data, (linked.data || []).filter((row) => String(row.id) !== String(id)))
  }
  const row = { name: required(input.name, 'Plan name'), category: required(input.category, 'Category'), slots_per_account: slots, default_months: months, price_zmw: price, provider_cost_usd: providerCostUsd }
  if (!id) Object.assign(row, { is_shared_plan: true, is_active: Boolean(expense) })
  if (expense) Object.assign(row, { activation_transaction_id: expense.reference, activation_bank_transaction_id: expense.id, is_active: true })
  const client = root.schema('ve').from('products')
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
