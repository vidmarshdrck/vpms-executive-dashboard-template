import { createElement, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import Shell, { LoginScreen } from '../src/vhpms/Shell.jsx'
import VeWorkspace from '../src/vhpms/VeWorkspace.jsx'
import ProfilePage from '../src/vhpms/ProfilePage.jsx'
import ActivitiesBoard from '../src/vhpms/ActivitiesBoard.jsx'
import { emptyBooks } from '../src/vhpms/books.js'
import { emptyActivities } from '../src/vhpms/activities.js'
import { clearSession, readSession, saveSession, signIn } from '../src/vhpms/auth.js'
import { signInVePreview } from '../src/vhpms/vePreviewAuth.js'
import { buildWorkspace } from '../src/vhpms/veData.js'
import { fundRows } from '../src/vhpms/veOperations.js'
import { matchCustomerPayment, matchPlanExpense } from '../src/vhpms/veCustomerPayments.js'
import { nextCustomerId, recentUnclaimedIncome } from '../src/vhpms/vePreviewRules.js'
import { changePreviewFamilyMember, disconnectPreviewCustomer } from '../src/vhpms/veFamilyMembership.js'
import { findOwnerByNameOrEmail } from '../src/vhpms/veOwnerMatch.js'
import BusinessWorkspace from '../src/vhpms/BusinessWorkspace.jsx'
import { CORE_BUSINESS_IDS, buildAdapterModel } from '../src/vhpms/businessSources.js'

const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' })
const PREVIEW_VIEW_KEY = 'vhpms-ve-preview-view'
const PREVIEW_RECORDS_KEY = 'vhpms-ve-preview-records-v1'
function readPreviewRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREVIEW_RECORDS_KEY) || 'null')
    if (saved?.sources?.customers?.rows && saved?.sources?.familyAccounts?.rows && Array.isArray(saved?.budgets)) return { ...saved, sources: mergePreviewSeed(normalizeCustomerIds(saved.sources)) }
  } catch { /* browser storage unavailable or previous data invalid */ }
  return { sources: demoSources, budgets: demoBudgets }
}

function mergePreviewSeed(saved) {
  const keys = { customers: 'cid', familyAccounts: 'fid', accountAgents: 'aaid', orders: 'oid', expenses: 'id', products: 'id', bankAccounts: 'id', bankTransactions: 'id', marketing: 'id', marketingSpend: 'id' }
  const result = { ...saved }
  for (const [table, key] of Object.entries(keys)) {
    if (!saved[table]?.rows || !demoSources[table]?.rows) continue
    const existing = new Set(saved[table].rows.map((row) => String(row[key])))
    result[table] = { ...saved[table], rows: [...saved[table].rows, ...demoSources[table].rows.filter((row) => !existing.has(String(row[key])))] }
  }
  return result
}

function normalizeCustomerIds(sources) {
  const customers = sources.customers.rows
  const used = new Set(customers.map((row) => String(row.cid || '').toUpperCase()).filter((id) => /^V\d{3}$/.test(id)))
  const replacements = new Map()
  for (const row of customers) {
    const old = String(row.cid || '')
    if (/^V\d{3}$/i.test(old)) continue
    for (let number = 1; number <= 999; number += 1) {
      const id = `V${String(number).padStart(3, '0')}`
      if (used.has(id)) continue
      used.add(id); replacements.set(old, id); break
    }
  }
  if (!replacements.size) return sources
  const replaced = (value) => replacements.get(String(value || '')) || value
  return { ...sources,
    customers: { ...sources.customers, rows: customers.map((row) => ({ ...row, cid: replaced(row.cid) })) },
    orders: { ...sources.orders, rows: sources.orders.rows.map((row) => ({ ...row, cid: replaced(row.cid) })) },
    bankTransactions: { ...sources.bankTransactions, rows: sources.bankTransactions.rows.map((row) => ({ ...row, customer_id: replaced(row.customer_id) })) },
    familyAccounts: { ...sources.familyAccounts, rows: sources.familyAccounts.rows.map((row) => {
      const next = { ...row }
      for (let slot = 1; slot <= 5; slot += 1) if (next[`slot_${slot}`]) next[`slot_${slot}`] = replaced(next[`slot_${slot}`])
      return next
    }) },
  }
}

function paidAssignments(sources, values, products) {
  return products.map((product) => {
    const fid = String(values[`family_${product}`] || '')
    const slot = Number(values[`slot_${product}`])
    const family = sources.familyAccounts.rows.find((row) => String(row.fid) === fid && row.product === product)
    if (!family || !Number.isInteger(slot) || slot < 1 || slot > Number(family.slots_total) || family[`slot_${slot}`]) throw new Error(`Choose an available ${product} family and slot.`)
    return { fid, slot }
  })
}

function assignPaid(sources, cid, payment, products, assignments) {
  const date = payment.dueDate
  return { ...sources,
    customers: { ...sources.customers, rows: sources.customers.rows.map((row) => String(row.cid) === String(cid) ? { ...row, status: 'CONNECTED', products, due_date: date, product_due_dates: Object.fromEntries(products.map((product) => [product, date])), payment_transaction_id: payment.reference, payment_bank_transaction_id: payment.id, claimed_payment_ids: [...new Set([...(row.claimed_payment_ids || []), String(payment.id)])], payment_products: products, total_spent: Number(row.total_spent || 0) + payment.amount } : row) },
    familyAccounts: { ...sources.familyAccounts, rows: sources.familyAccounts.rows.map((row) => {
      const assignment = assignments.find((item) => item.fid === String(row.fid))
      if (!assignment) return row
      const next = { ...row, [`slot_${assignment.slot}`]: cid }
      next.slots_taken = Array.from({ length: 5 }, (_, index) => next[`slot_${index + 1}`]).filter(Boolean).length
      return next
    }) },
  }
}

// Public preview records are synthetic. Live VE records are never embedded in Pages.
import previewSeed from './ve-preview-seed.json'
const demoSources = previewSeed.sources
const demoBudgets = previewSeed.budgets

const vaiModel = buildAdapterModel('vai', {
  [`finance.invoices.${CORE_BUSINESS_IDS.vai}`]: { access: 'ok', rows: [{ id: 'i1', invoice_number: 'VAI-14', client_name: 'Acme Mining', issue_date: '2026-11-02', due_date: '2026-11-20', total: '2500.00', status: 'sent' }, { id: 'i2', invoice_number: 'VAI-15', client_name: 'Kafue Grid', issue_date: '2026-10-12', due_date: '2026-10-30', total: '1800.00', status: 'paid' }], message: '' },
  'vai.clients': { access: 'ok', rows: [{ id: 'c1', business_name: 'Acme Mining', status: 'active', start_date: '2026-09-01' }], message: '' },
  'vai.prospects': { access: 'ok', rows: [{ id: 'p1', business_name: 'Lusaka Mills', pipeline_stage: 'proposal', created_at: '2026-11-01' }], message: '' },
  'vai.contracts': { access: 'ok', rows: [{ id: 'k1', title: 'Support retainer', status: 'active', end_date: '2026-11-18', monthly_value_zmw: 400 }], message: '' },
  'vai.services': { access: 'empty', rows: [], message: '' },
  [`pms.tasks.${CORE_BUSINESS_IDS.vai}`]: { access: 'ok', rows: [{ id: 't1', title: 'Model review', status: 'open', due_at: '2026-11-16' }], message: '' },
  [`pms.projects.${CORE_BUSINESS_IDS.vai}`]: { access: 'empty', rows: [], message: '' },
}, TODAY)

const books = emptyBooks()
books.entries = [{ id: 'local-1', businessId: 'vai', kind: 'expense', title: 'Browser expense line', group: 'Local', amount: 15, date: '2026-11-02', status: 'Paid' }]
export function Harness() {
  const [auth, setAuth] = useState(() => readSession())
  const [view, setView] = useState(() => {
    const shot = new URLSearchParams(window.location.search).get('shot')
    if (window.location.hash === '#login' || shot === 'login') return 'login'
    if (!readSession()) return 'login'
    if (shot === 'profile' || shot === 'activities') return shot
    try {
      const stored = sessionStorage.getItem(PREVIEW_VIEW_KEY)
      if (['business', 'profile', 'activities'].includes(stored)) return stored
    } catch { /* browser storage unavailable */ }
    return 'business'
  })
  useEffect(() => {
    try { if (auth && view !== 'login') sessionStorage.setItem(PREVIEW_VIEW_KEY, view) } catch { /* browser storage unavailable */ }
  }, [auth, view])
  const [loginError, setLoginError] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [initialRecords] = useState(readPreviewRecords)
  const [sources, setSources] = useState(initialRecords.sources)
  const [budgets, setBudgets] = useState(initialRecords.budgets)
  useEffect(() => { try { localStorage.setItem(PREVIEW_RECORDS_KEY, JSON.stringify({ sources, budgets })) } catch { /* browser storage unavailable */ } }, [sources, budgets])
  const [menu, setMenu] = useState(false)
  const [composing, setComposing] = useState(false)
  const [activities, setActivities] = useState(() => emptyActivities())
  const isEsther = auth?.username === 'estatembo'
  const businessId = !isEsther && new URLSearchParams(window.location.search).get('business') === 'vai' ? 'vai' : 've'
  const business = books.businesses.find((item) => item.id === businessId)
  const previewBooks = isEsther ? { ...books, businesses: books.businesses.filter((item) => item.id === 've') } : books
  const model = buildWorkspace(sources, TODAY)
  model.preview = true
  model.budgets = budgets
  model.forecast = previewSeed.forecast
  function changeTable(table, change) {
    setSources((current) => ({ ...current, [table]: { ...current[table], rows: change(current[table].rows) } }))
  }
  const previewActions = {
    exportRecords() { const payload = JSON.stringify({ exported_at: new Date().toISOString(), sources, budgets, forecast: previewSeed.forecast }, null, 2); const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' })); const link = document.createElement('a'); link.href = url; link.download = `ve-preview-records-${TODAY}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) },
    familyMember(sourceId, slot, cid, targetId, targetSlot) { const next = changePreviewFamilyMember(sources.familyAccounts.rows, sources.customers.rows, sourceId, slot, cid, targetId, targetSlot); setSources((current) => ({ ...current, familyAccounts: { ...current.familyAccounts, rows: next.familyAccounts }, customers: { ...current.customers, rows: next.customers } })) },
    customerStatus(id, status) { if (status === 'DISCONNECTED') { setSources((current) => { const next = disconnectPreviewCustomer(current.familyAccounts.rows, current.customers.rows, id); return { ...current, familyAccounts: { ...current.familyAccounts, rows: next.familyAccounts }, customers: { ...current.customers, rows: next.customers } } }) } else changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, status } : row)) },
    customerDueDate(id, due_date) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, due_date: due_date || null } : row)) },
    customerProducts(id, products) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, products } : row)) },
    customerWhatsApp(id, link, phone) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, whatsapp_link: link, phone } : row)) },
    customerContact(id, values) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, name: String(values.name || '').trim(), nickname: String(values.nickname || '').trim() || null, phone: String(values.phone || '').trim() || null, email: String(values.email || '').trim() || null } : row)) },
    familyPaid(id, paid_status, transactionId = null) { changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, paid_status, payment_bank_transaction_id: paid_status === 'Paid' ? transactionId : null } : row)) },
    familyActivity(id, activity_status) { changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, activity_status, paid_status: activity_status === 'Inactive' ? 'Unpaid' : row.paid_status, payment_bank_transaction_id: activity_status === 'Inactive' ? null : row.payment_bank_transaction_id } : row)) },
    familyDetails(id, values) { changeTable('accountAgents', (rows) => rows.map((row) => row.aaid === values.aaid ? { ...row, name: values.owner_name, email: values.email, phone: values.owner_phone } : row)); changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, product: values.product, due_date: values.due_date, email: values.email, owner_phone: values.owner_phone, slots_total: Number(values.slots_total) } : row.aaid === values.aaid ? { ...row, email: values.email, owner_phone: values.owner_phone } : row)) },
    familyWhatsApp(id, link, phone) { changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, whatsapp_link: link, owner_phone: phone } : row)) },
    productActive(id, is_active) { changeTable('products', (rows) => rows.map((row) => String(row.id) === String(id) ? { ...row, is_active } : row)) },
    productSave(values, id) { const price = Number(values.price_zmw); const months = Number(values.default_months); if (!(price > 0)) throw new Error('Price per month must be greater than zero.'); if (!Number.isInteger(months) || months < 2 || months > 36) throw new Error('Minimum months must be from 2 to 36.'); const expense = values.activation_transaction_id ? matchPlanExpense(values.activation_transaction_id, model.bankTransactions, model.products.filter((row) => row.id !== id)) : null; const row = { name: values.name, category: values.category, price_zmw: price, provider_cost_usd: values.provider_cost_usd === '' ? null : Number(values.provider_cost_usd), default_months: months, slots_per_account: Number(values.slots_per_account) }; if (expense) Object.assign(row, { activation_transaction_id: expense.reference, activation_bank_transaction_id: expense.id, is_active: true }); if (!id) Object.assign(row, { is_shared_plan: true, is_active: Boolean(expense) }); changeTable('products', (rows) => id ? rows.map((item) => String(item.id) === String(id) ? { ...item, ...row } : item) : [...rows, { id: `demo-${crypto.randomUUID()}`, ...row }]) },
    fundDetails(id, values, accounts) { const replacements = fundRows(values, accounts); changeTable('bankTransactions', (rows) => { const old = rows.find((row) => String(row.id) === String(id)); if (!old) throw new Error('Transaction was not found.'); const linked = old.transfer_group ? rows.filter((row) => row.transfer_group === old.transfer_group) : [old]; const removed = new Set(linked.map((row) => String(row.id))); const nextId = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1; return [...rows.filter((row) => !removed.has(String(row.id))), ...replacements.map((row, index) => ({ ...row, id: linked[index]?.id || nextId + index }))] }) },
    sourceDetails(source, id, values, accounts) { const [entry] = fundRows(values, accounts); if ((source === 'Order' ? 'income' : 'expense') !== values.direction) throw new Error('This source record keeps its original flow.'); if (accounts.find((account) => account.id === entry.account_id)?.currency !== 'ZMW') throw new Error('Choose a ZMW account.'); const table = source === 'Order' ? 'orders' : 'expenses'; const key = source === 'Order' ? 'oid' : 'id'; changeTable(table, (rows) => rows.map((row) => String(row[key]) === String(id) ? { ...row, date: entry.txn_date, txn_at: entry.txn_at, amount: Math.abs(entry.amount), months: entry.months_paid, fund_account_id: entry.account_id, transaction_id: entry.reference, family_account_id: entry.family_account_id, slot_no: entry.slot_no, [source === 'Order' ? 'product' : 'category']: entry.category } : row)) },
    customer(values) {
      const products = Array.isArray(values.products) ? values.products : []
      const payment = values.payment_status === 'PAID' ? matchCustomerPayment(values.transaction_id, model.bankTransactions, model.customers) : null
      if (payment && !recentUnclaimedIncome(model.bankTransactions, model.customers, TODAY).some((row) => String(row.id) === String(payment.id))) throw new Error('Choose a recent unclaimed income transaction.')
      const assignments = payment ? paidAssignments(sources, values, products) : []
      const cid = nextCustomerId(sources.customers.rows)
      setSources((current) => {
        const withCustomer = { ...current, customers: { ...current.customers, rows: [...current.customers.rows, { cid, name: values.name, nickname: values.nickname, phone: values.phone, email: values.email, products, status: 'LEAD', due_date: null, date_joined: TODAY, total_spent: 0 }] } }
        return payment ? assignPaid(withCustomer, cid, payment, products, assignments) : withCustomer
      })
    },
    completeLead(id, values) {
      const customer = model.customers.find((row) => row.id === id)
      if (!customer || customer.status !== 'LEAD') throw new Error('Choose an existing lead.')
      const payment = matchCustomerPayment(values.transaction_id, model.bankTransactions, model.customers)
      if (!recentUnclaimedIncome(model.bankTransactions, model.customers, TODAY).some((row) => String(row.id) === String(payment.id))) throw new Error('Choose a recent unclaimed income transaction.')
      const products = String(customer.products || '').split(',').map((item) => item.trim()).filter((item) => item && item !== 'None')
      if (!products.length) throw new Error('Choose a product before connecting this lead.')
      const assignments = paidAssignments(sources, values, products)
      setSources((current) => assignPaid(current, id, payment, products, assignments))
    },
    recordCustomerPayment(id, reference, products) {
      const customer = model.customers.find((row) => row.id === id)
      if (!customer) throw new Error('Customer not found.')
      const payment = matchCustomerPayment(reference, model.bankTransactions, model.customers)
      if (!recentUnclaimedIncome(model.bankTransactions, model.customers, TODAY, 30, id).some((row) => String(row.id) === String(payment.id))) throw new Error('Choose a recent unclaimed income transaction.')
      const selected = products.length ? products : String(customer.products).split(',').map((item) => item.trim()).filter(Boolean)
      setSources((current) => ({ ...current,
        customers: { ...current.customers, rows: current.customers.rows.map((row) => String(row.cid) === id ? { ...row, product_due_dates: { ...row.product_due_dates, ...Object.fromEntries(selected.map((product) => [product, payment.dueDate])) }, due_date: payment.dueDate, payment_transaction_id: payment.reference, payment_bank_transaction_id: payment.id, claimed_payment_ids: [...new Set([...(row.claimed_payment_ids || []), String(payment.id)])], payment_products: selected, total_spent: Number(row.total_spent || 0) + payment.amount } : row) },
        bankTransactions: { ...current.bankTransactions, rows: current.bankTransactions.rows.map((row) => String(row.id) === String(payment.id) ? { ...row, customer_id: id } : row) },
      }))
    },
    addProductPayment(id, selectedProducts, addedProducts, reference, values) {
      const payment = matchCustomerPayment(reference, model.bankTransactions, model.customers)
      if (!recentUnclaimedIncome(model.bankTransactions, model.customers, TODAY, 30, id).some((row) => String(row.id) === String(payment.id))) throw new Error('Choose a recent unclaimed income transaction.')
      const assignments = paidAssignments(sources, values, addedProducts)
      setSources((current) => {
        const customer = current.customers.rows.find((row) => String(row.cid) === id)
        const dueDates = { ...customer.product_due_dates, ...Object.fromEntries(addedProducts.map((product) => [product, payment.dueDate])) }
        const withPayment = { ...current,
          customers: { ...current.customers, rows: current.customers.rows.map((row) => String(row.cid) === id ? { ...row, products: selectedProducts, product_due_dates: dueDates, due_date: Object.values(dueDates).sort()[0] || payment.dueDate, payment_transaction_id: payment.reference, payment_bank_transaction_id: payment.id, claimed_payment_ids: [...new Set([...(row.claimed_payment_ids || []), String(payment.id)])], payment_products: addedProducts, total_spent: Number(row.total_spent || 0) + payment.amount } : row) },
          bankTransactions: { ...current.bankTransactions, rows: current.bankTransactions.rows.map((row) => String(row.id) === String(payment.id) ? { ...row, customer_id: id } : row) },
        }
        return { ...withPayment, familyAccounts: { ...withPayment.familyAccounts, rows: withPayment.familyAccounts.rows.map((row) => { const assignment = assignments.find((item) => item.fid === String(row.fid)); if (!assignment) return row; const next = { ...row, [`slot_${assignment.slot}`]: id }; next.slots_taken = Array.from({ length: 5 }, (_, index) => next[`slot_${index + 1}`]).filter(Boolean).length; return next }) } }
      })
    },
    family(values) { const name = String(values.owner_name || '').trim(); if (!name) throw new Error('Enter an owner name.'); const match = findOwnerByNameOrEmail(sources.accountAgents.rows, name, values.email); const used = new Set(sources.accountAgents.rows.map((row) => row.aaid)); const number = Array.from({ length: 900 }, (_, offset) => 999 - offset).find((candidate) => !used.has(`FV${candidate}`)); const aaid = match?.aaid || `FV${number}`; if (sources.familyAccounts.rows.some((row) => row.aaid === aaid && String(row.product).toLowerCase() === String(values.product).toLowerCase())) throw new Error('This owner already has a family account for that product.'); if (!match) changeTable('accountAgents', (rows) => [...rows, { aaid, name, email: values.email, phone: values.owner_phone }]); changeTable('familyAccounts', (rows) => [...rows, { fid: Math.max(100, ...rows.map((row) => Number(row.fid) || 0)) + 1, aaid, product: values.product, email: values.email || match?.email, owner_phone: values.owner_phone || match?.phone, due_date: values.due_date, paid_status: 'Unpaid', slots_total: Number(values.slots_total), slots_taken: 0 }]) },
    fund(values, accounts) { const entries = fundRows(values, accounts); changeTable('bankTransactions', (rows) => { const nextId = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1; return [...rows, ...entries.map((entry, index) => ({ ...entry, id: nextId + index, balance: null }))] }) },
    account(values) { const id = `demo-${crypto.randomUUID()}`; changeTable('bankAccounts', (rows) => [...rows, { id, label: values.label, bank: values.bank, currency: values.currency, account_last4: values.account_last4, opening_balance: values.opening_balance === '' ? null : Number(values.opening_balance) }]); return { data: { id } } },
    accountDetails(id, values) { changeTable('bankAccounts', (rows) => rows.map((row) => String(row.id) === String(id) ? { ...row, label: values.label, reported_balance: values.reported_balance } : row)) },
    budget(values) { setBudgets((rows) => [...rows, { id: crypto.randomUUID(), month: `${values.month}-01`, category: values.category, actual_source: values.actual_source, planned_zmw: Number(values.planned_zmw) }]) },
    post(values, file) { if (['Story', 'Reel'].includes(values.post_format) && !file) throw new Error('Attach a photo or video.'); changeTable('marketing', (rows) => [...rows, { id: crypto.randomUUID(), date: values.scheduled_at.slice(0, 10), scheduled_at: values.scheduled_at, channel: values.channel, campaign: values.campaign, hook_used: values.caption, post_format: values.post_format, publication_status: 'planned', media_path: file ? URL.createObjectURL(file) : null }]) },
  }
  if (!auth || view === 'login') return createElement(LoginScreen, { error: loginError, busy: loginBusy, previewHint: 'Use your VPMS username and password. Sample preview edits stay in this browser.', onSubmit: async (event) => { event.preventDefault(); if (loginBusy) return; const values = Object.fromEntries(new FormData(event.currentTarget)); setLoginBusy(true); setLoginError(''); try { const result = await signInVePreview(values.username, values.password, (username, password) => signIn(username, password, { createClient: (url, key) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) })); if (!result.ok) { setLoginError(result.error); return } saveSession(result.user, 'preview'); setAuth({ ...result.user, token: 'preview' }); setView('business') } finally { setLoginBusy(false) } } })
  return createElement(Shell, {
    user: auth,
    view,
    menu,
    setMenu,
    mode: 'businesses',
    books: previewBooks,
    businessId,
    title: view === 'activities' ? 'Activities' : view === 'profile' ? 'Profile' : business.name,
    today: TODAY,
    onOpen: (id) => { setView(id); setMenu(false) },
    onLive: () => {},
    onBack: () => setView('business'),
    onBusiness: (id) => { if (isEsther && id !== 've') return; setView('business'); setMenu(false) },
    onRole: () => {},
  }, businessId === 'vai'
    ? createElement(BusinessWorkspace, { key: business.id, business, model: vaiModel, today: TODAY })
    : view === 'profile'
    ? createElement(ProfilePage, { user: auth, onLogout: () => { clearSession(); try { sessionStorage.removeItem(PREVIEW_VIEW_KEY); sessionStorage.removeItem('vhpms-ve-tab') } catch { /* browser storage unavailable */ } setAuth(null); setView('login') } })
    : view === 'activities'
    ? createElement(ActivitiesBoard, { state: activities, composing, onChange: setActivities })
    : createElement(VeWorkspace, { business, model, today: TODAY, token: auth.token || '', previewActions }))
}

createRoot(document.getElementById('root')).render(createElement(Harness))
