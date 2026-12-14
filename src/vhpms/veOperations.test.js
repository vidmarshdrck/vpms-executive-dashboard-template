import test from 'node:test'
import assert from 'node:assert/strict'
import { addCustomer, fundRows, transferUsd, updateCustomerContact, updateProductActive } from './veOperations.js'
import { accountClosingBalance } from './bankBudget.js'

const accounts = [{ id: 'zmw', currency: 'ZMW' }, { id: 'usd', currency: 'USD' }]

test('customer create and contact edit preserve every phone digit in Supabase writes', async () => {
  const originalFetch = globalThis.fetch
  const writes = []
  globalThis.fetch = async (_url, init) => {
    const method = init.method || 'GET'
    if (method === 'GET') return new Response(JSON.stringify([{ cid: 'V001' }]), { status: 200, headers: { 'content-type': 'application/json' } })
    const row = JSON.parse(init.body)
    writes.push({ method, row })
    return new Response(JSON.stringify(row), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const env = { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable' }
    const phone = '+260 97 123 4567'
    await addCustomer('owner-token', { name: 'Full Number', phone }, env)
    await updateCustomerContact('owner-token', 'V002', { name: 'Full Number', phone, email: 'customer@example.com' }, env)
    assert.deepEqual(writes.map(({ method, row }) => [method, row.cid, row.phone]), [['POST', 'V002', '260971234567'], ['PATCH', undefined, '260971234567']])
  } finally { globalThis.fetch = originalFetch }
})

test('customer saves store Zambian numbers in full with 260', async () => {
  const originalFetch = globalThis.fetch
  const phones = []
  globalThis.fetch = async (_url, init) => {
    const row = JSON.parse(init.body)
    phones.push(row.phone)
    return new Response(JSON.stringify(row), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const env = { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable' }
    for (const phone of ['977123456', '0977123456', '260977123456', '+260 977 123 456']) {
      await updateCustomerContact('owner-token', 'V002', { name: 'Full Number', phone }, env)
    }
    assert.deepEqual(phones, Array(4).fill('260977123456'))
  } finally { globalThis.fetch = originalFetch }
})

test('customer edit reports a shortened phone returned by the database', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_url, init) => new Response(JSON.stringify({ ...JSON.parse(init.body), phone: '0971234' }), { status: 200, headers: { 'content-type': 'application/json' } })
  try {
    const env = { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable' }
    await assert.rejects(updateCustomerContact('owner-token', 'V002', { name: 'Full Number', phone: '0971234567' }, env), /full saved phone/)
  } finally { globalThis.fetch = originalFetch }
})

test('plan status writes Active and Disabled directly, even without an expense link', async () => {
  const originalFetch = globalThis.fetch
  const writes = []
  globalThis.fetch = async (url, init) => {
    writes.push({ url: String(url), method: init.method, schema: new Headers(init.headers).get('Content-Profile'), body: JSON.parse(init.body) })
    return new Response(JSON.stringify([{ id: 'p1', is_active: writes.length === 1 }]), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const env = { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable' }
    await updateProductActive('owner-token', 'p1', true, env)
    await updateProductActive('owner-token', 'p1', false, env)
    assert.deepEqual(writes.map((write) => [write.method, write.schema, write.body.is_active]), [['PATCH', 've', true], ['PATCH', 've', false]])
    assert.ok(writes.every((write) => write.url.includes('/rest/v1/products?id=eq.p1')))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a ZMW to USD transfer records two account legs and the transaction-time FCB quote', () => {
  const rows = fundRows({
    direction: 'transfer', account_id: 'zmw', to_account_id: 'usd', amount: '250',
    occurred_at: '2026-12-03T10:00', description: 'Move to dollar account',
    family_account_id: '12', slot_no: '2', fx_rate: '25', fx_quoted_at: '2026-12-03T09:59', fx_evidence: 'FCB transfer receipt 123',
  }, accounts)
  assert.equal(transferUsd(250, 25), 10)
  assert.deepEqual(rows.map((row) => row.amount), [-250, 10])
  assert.equal(rows[0].transfer_group, rows[1].transfer_group)
  assert.equal(rows[1].orig_amount_usd, 10)
  assert.equal(rows[0].family_account_id, null)
  assert.equal(rows[0].slot_no, null)
  assert.equal(rows[1].family_account_id, null)
  assert.equal(rows[1].slot_no, null)
  assert.match(rows[0].fx_source, /First Capital Bank/)
  assert.equal(rows[0].fx_evidence, 'FCB transfer receipt 123')
  assert.throws(() => fundRows({ direction: 'transfer', account_id: 'zmw', to_account_id: 'usd', amount: 250, occurred_at: '2026-12-03T10:00', description: 'Transfer', fx_rate: 25, fx_quoted_at: '2026-12-02T10:00' }, accounts), /transaction date/)
})

test('a recorded balance includes later ledger rows without their own balance snapshot', () => {
  const account = { id: 'zmw', openingBalance: 100 }
  const transactions = [
    { id: 1, accountId: 'zmw', date: '2026-12-01', amount: 10, balance: 110 },
    { id: 2, accountId: 'zmw', date: '2026-12-02', amount: -25, balance: null },
  ]
  assert.equal(accountClosingBalance(account, transactions, '2026-12-01'), 110)
  assert.equal(accountClosingBalance(account, transactions, '2026-12-03'), 85)
})

test('income records the number of months paid without splitting the ledger movement', () => {
  const [row] = fundRows({ direction: 'income', account_id: 'zmw', amount: 200, occurred_at: '2026-11-03T10:00', reference: 'CASH-200', category: 'Netflix', months_paid: '2' }, accounts)
  assert.equal(row.amount, 200)
  assert.equal(row.months_paid, 2)
  assert.equal(row.txn_date, '2026-11-03')
  assert.throws(() => fundRows({ direction: 'income', account_id: 'zmw', amount: 200, occurred_at: '2026-11-03T10:00', reference: 'CASH-200', category: 'Netflix', months_paid: '0' }, accounts), /Months covered/)
})

test('income keeps the payer and combo products in the bank ledger', () => {
  const [row] = fundRows({ direction: 'income', account_id: 'zmw', amount: 310, occurred_at: '2026-12-05T12:00', reference: 'TEST-RECEIPT', payer_name: 'Test Customer', payer_cid: 'C1', payer_due_date: '2026-12-10', products: ['Netflix 4KHD', 'Apple Music'], months_paid: 2, category: 'Netflix 4KHD' }, accounts)
  assert.equal(row.reference, 'TEST-RECEIPT')
  assert.equal(row.description, 'Test Customer')
  assert.equal(row.customer_id, 'C1')
  assert.equal(row.due_at_payment, '2026-12-10')
  assert.equal(row.category, 'Netflix 4KHD + Apple Music')
  assert.equal(row.months_paid, 2)
})

test('expenses retain a one-month default or a specified period', () => {
  const input = { direction: 'expense', account_id: 'zmw', amount: 90, occurred_at: '2026-12-01T11:45', reference: 'EXP-1', category: 'Subscriptions' }
  assert.equal(fundRows(input, accounts)[0].months_paid, 1)
  const [row] = fundRows({ ...input, months_paid: '3' }, accounts)
  assert.equal(row.amount, -90)
  assert.equal(row.months_paid, 3)
  assert.throws(() => fundRows({ ...input, months_paid: '0' }, accounts), /Months covered/)
})
