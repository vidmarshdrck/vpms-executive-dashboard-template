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
    if (saved?.sources?.customers?.rows && saved?.sources?.familyAccounts?.rows && Array.isArray(saved?.budgets)) return saved
  } catch { /* browser storage unavailable or previous data invalid */ }
  return { sources: demoSources, budgets: demoBudgets }
}
// Public preview records are synthetic. Live VE records are never embedded in Pages.
const demoSources = {
  familyAccounts: { access: 'ok', rows: [
    { fid: 301, aaid: 'FV301', product: 'Netflix 4KHD', due_date: '2026-12-05', paid_status: 'Unpaid', slots_total: 5, slots_taken: 2, slot_1: 'SAMPLE-C1', slot_2: 'SAMPLE-C2' },
    { fid: 302, aaid: 'FV301', product: 'Spotify', due_date: '2026-12-12', paid_status: 'Paid', slots_total: 5, slots_taken: 2, slot_1: 'SAMPLE-C3', slot_2: 'SAMPLE-C2' },
    { fid: 303, aaid: 'FV302', product: 'Apple Music', due_date: '2026-12-18', paid_status: 'Unpaid', slots_total: 5, slots_taken: 1, slot_1: 'SAMPLE-C4' },
    { fid: 304, aaid: 'FV302', product: 'Netflix 4KHD', due_date: '2026-12-20', paid_status: 'Unpaid', slots_total: 5, slots_taken: 0 },
  ] },
  accountAgents: { access: 'ok', rows: [
    { aaid: 'FV301', name: 'Sample owner A', email: 'sample.owner@gmail.com' }, { aaid: 'FV302', name: 'Sample owner B' },
  ] },
  customers: { access: 'ok', rows: [
    { cid: 'SAMPLE-C1', name: 'Sample customer A', phone: '', email: 'sample.customer@gmail.com', products: ['Netflix'], status: 'CONNECTED', total_spent: 300, due_date: '2026-12-05' },
    { cid: 'SAMPLE-C2', name: 'Sample customer B', phone: '', products: ['Netflix 4KHD', 'Spotify'], status: 'CONNECTED', total_spent: 290, due_date: '2027-02-02' },
    { cid: 'SAMPLE-C3', name: 'Sample customer C', phone: '', products: ['Spotify'], status: 'DISCONNECTED', total_spent: 80, due_date: '2026-12-12' },
    { cid: 'SAMPLE-C4', name: 'Sample customer D', phone: '', products: ['Apple Music'], status: 'CONNECTED', total_spent: 70, due_date: '2026-12-18' },
  ] },
  orders: { access: 'ok', rows: [
    { oid: 'SAMPLE-O1', date: '2026-11-03', amount: 200, months: 2, product: 'Netflix 4KHD', cid: 'SAMPLE-C1', status: 'CONNECTED', family_account_id: 301, fund_account_id: 'sample-mtn', transaction_id: 'DEMO-ORDER-1', txn_at: '2026-11-03T09:10:00Z' },
    { oid: 'SAMPLE-O2', date: '2026-12-02', amount: 180, months: 2, product: 'Netflix 4KHD', cid: 'SAMPLE-C2', status: 'CONNECTED', family_account_id: 301, transaction_id: 'DEMO-COMBO-1' },
    { oid: 'SAMPLE-O3', date: '2026-12-02', amount: 110, months: 2, product: 'Spotify', cid: 'SAMPLE-C2', status: 'CONNECTED', family_account_id: 302, transaction_id: 'DEMO-COMBO-1' },
  ] },
  expenses: { access: 'ok', rows: [
    { id: 1, date: '2026-12-01', amount: 90, months: 1, category: 'Subscriptions', status: 'Paid', payee: 'Sample provider', family_account_id: 301, fund_account_id: 'sample-fnb', transaction_id: 'DEMO-EXPENSE-1', txn_at: '2026-12-01T11:45:00Z' },
  ] },
  marketing: { access: 'ok', rows: [] },
  marketingSpend: { access: 'ok', rows: [] },
  products: { access: 'ok', rows: [
    { id: 'sample-p1', name: 'Netflix 4KHD', category: 'streaming', is_shared_plan: true, slots_per_account: 5, default_months: 2, price_zmw: 100, is_active: true },
    { id: 'sample-p2', name: 'Spotify', category: 'music', is_shared_plan: true, slots_per_account: 5, default_months: 2, price_zmw: 55, is_active: true },
    { id: 'sample-p3', name: 'Apple Music', category: 'music', is_shared_plan: true, slots_per_account: 5, default_months: 2, price_zmw: 55, is_active: true },
    { id: 'sample-p4', name: 'Prime Video', category: 'streaming', is_shared_plan: true, slots_per_account: 5, default_months: 2, price_zmw: 70, is_active: true },
    { id: 'sample-p5', name: 'Super Duolingo', category: 'education', is_shared_plan: true, slots_per_account: 5, default_months: 3, price_zmw: 50, is_active: true },
  ] },
  bankAccounts: { access: 'ok', rows: [
    { id: 'sample-mtn', label: 'MTN', bank: 'MTN', currency: 'ZMW', opening_balance: 200 },
    { id: 'sample-airtel', label: 'Airtel', bank: 'Airtel', currency: 'ZMW', opening_balance: 100 },
    { id: 'sample-fnb', label: 'FNB', bank: 'FNB', currency: 'ZMW', opening_balance: 300 },
    { id: 'sample-usd', label: 'USD account', bank: 'First Capital Bank', currency: 'USD', opening_balance: 0 },
  ] },
  bankTransactions: { access: 'ok', rows: [
    { id: 1, account_id: 'sample-mtn', txn_date: '2026-12-01', description: 'Sample income', reference: 'DEMO-INCOME-1', amount: 150, months_paid: 1, category: 'Subscriptions', family_account_id: '301', slot_no: 1 },
    { id: 2, account_id: 'sample-fnb', txn_date: '2026-12-02', description: 'Sample expense', reference: 'DEMO-EXPENSE-1', amount: -90, months_paid: 1, category: 'Subscriptions', family_account_id: '301' },
    { id: 3, account_id: 'sample-usd', txn_date: '2026-12-03', description: 'Sample FX transfer', amount: 12, category: 'transfer_in', fx_rate: 25, orig_amount_usd: 12 },
  ] },
}
const demoBudgets = [{ id: 'sample-budget', month: '2026-12-01', category: 'Subscriptions', actual_source: 'bank', planned_zmw: 200 }]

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
  const [sources, setSources] = useState(() => readPreviewRecords().sources)
  const [budgets, setBudgets] = useState(() => readPreviewRecords().budgets)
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
  function changeTable(table, change) {
    setSources((current) => ({ ...current, [table]: { ...current[table], rows: change(current[table].rows) } }))
  }
  const previewActions = {
    familyMember(sourceId, slot, cid, targetId, targetSlot) { const next = changePreviewFamilyMember(sources.familyAccounts.rows, sources.customers.rows, sourceId, slot, cid, targetId, targetSlot); setSources((current) => ({ ...current, familyAccounts: { ...current.familyAccounts, rows: next.familyAccounts }, customers: { ...current.customers, rows: next.customers } })) },
    customerStatus(id, status) { if (status === 'DISCONNECTED') { setSources((current) => { const next = disconnectPreviewCustomer(current.familyAccounts.rows, current.customers.rows, id); return { ...current, familyAccounts: { ...current.familyAccounts, rows: next.familyAccounts }, customers: { ...current.customers, rows: next.customers } } }) } else changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, status } : row)) },
    customerDueDate(id, due_date) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, due_date: due_date || null } : row)) },
    customerProducts(id, products) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, products } : row)) },
    customerWhatsApp(id, link, phone) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, whatsapp_link: link, phone } : row)) },
    familyPaid(id, paid_status) { changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, paid_status } : row)) },
    familyActivity(id, activity_status) { changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, activity_status } : row)) },
    familyDetails(id, values) { changeTable('accountAgents', (rows) => rows.map((row) => row.aaid === values.aaid ? { ...row, name: values.owner_name, email: values.email, phone: values.owner_phone } : row)); changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, product: values.product, due_date: values.due_date, email: values.email, owner_phone: values.owner_phone, slots_total: Number(values.slots_total) } : row.aaid === values.aaid ? { ...row, email: values.email, owner_phone: values.owner_phone } : row)) },
    familyWhatsApp(id, link, phone) { changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, whatsapp_link: link, owner_phone: phone } : row)) },
    productActive(id, is_active) { changeTable('products', (rows) => rows.map((row) => String(row.id) === String(id) ? { ...row, is_active } : row)) },
    productSave(values, id) { const price = Number(values.price_zmw); const months = Number(values.default_months); if (!(price > 0)) throw new Error('Price per month must be greater than zero.'); if (!Number.isInteger(months) || months < 2 || months > 36) throw new Error('Minimum months must be from 2 to 36.'); const expense = values.activation_transaction_id ? matchPlanExpense(values.activation_transaction_id, model.bankTransactions, model.products.filter((row) => row.id !== id)) : null; const row = { name: values.name, category: values.category, price_zmw: price, provider_cost_usd: values.provider_cost_usd === '' ? null : Number(values.provider_cost_usd), default_months: months, slots_per_account: Number(values.slots_per_account) }; if (expense) Object.assign(row, { activation_transaction_id: expense.reference, activation_bank_transaction_id: expense.id, is_active: true }); if (!id) Object.assign(row, { is_shared_plan: true, is_active: Boolean(expense) }); changeTable('products', (rows) => id ? rows.map((item) => String(item.id) === String(id) ? { ...item, ...row } : item) : [...rows, { id: `demo-${crypto.randomUUID()}`, ...row }]) },
    fundDetails(id, values, accounts) { const replacements = fundRows(values, accounts); changeTable('bankTransactions', (rows) => { const old = rows.find((row) => String(row.id) === String(id)); if (!old) throw new Error('Transaction was not found.'); const linked = old.transfer_group ? rows.filter((row) => row.transfer_group === old.transfer_group && String(row.id) !== String(id)) : []; const removed = new Set([String(id), ...linked.map((row) => String(row.id))]); const nextId = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1; return [...rows.filter((row) => !removed.has(String(row.id))), ...replacements.map((row, index) => ({ ...row, id: index ? linked[0]?.id || nextId : id }))] }) },
    sourceDetails(source, id, values, accounts) { const [entry] = fundRows(values, accounts); if ((source === 'Order' ? 'income' : 'expense') !== values.direction) throw new Error('This source record keeps its original flow.'); if (accounts.find((account) => account.id === entry.account_id)?.currency !== 'ZMW') throw new Error('Choose a ZMW account.'); const table = source === 'Order' ? 'orders' : 'expenses'; const key = source === 'Order' ? 'oid' : 'id'; changeTable(table, (rows) => rows.map((row) => String(row[key]) === String(id) ? { ...row, date: entry.txn_date, txn_at: entry.txn_at, amount: Math.abs(entry.amount), months: entry.months_paid, fund_account_id: entry.account_id, transaction_id: entry.reference, family_account_id: entry.family_account_id, slot_no: entry.slot_no, [source === 'Order' ? 'product' : 'category']: entry.category } : row)) },
    customer(values) { const payment = values.payment_status === 'PAID' ? matchCustomerPayment(values.transaction_id, model.bankTransactions, model.customers) : null; changeTable('customers', (rows) => [...rows, { cid: `demo-${crypto.randomUUID()}`, name: values.name, nickname: values.nickname, phone: values.phone, email: values.email, products: values.products || [], status: payment ? 'PAID' : 'LEAD', due_date: payment?.dueDate || null, date_joined: new Date().toISOString().slice(0, 10), payment_transaction_id: payment?.reference || null, payment_bank_transaction_id: payment?.id || null, payment_products: payment ? values.products || [] : null, total_spent: payment?.amount || 0 }]) },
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
    today: '2026-11-10',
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
