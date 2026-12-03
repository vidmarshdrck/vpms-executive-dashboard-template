import { createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import Shell, { LoginScreen } from '../src/vhpms/Shell.jsx'
import VeWorkspace from '../src/vhpms/VeWorkspace.jsx'
import ProfilePage from '../src/vhpms/ProfilePage.jsx'
import ActivitiesBoard from '../src/vhpms/ActivitiesBoard.jsx'
import { emptyBooks } from '../src/vhpms/books.js'
import { emptyActivities } from '../src/vhpms/activities.js'
import { clearSession, readSession, saveSession, signIn } from '../src/vhpms/auth.js'
import { buildWorkspace } from '../src/vhpms/veData.js'
import { fundRows } from '../src/vhpms/veOperations.js'
import BusinessWorkspace from '../src/vhpms/BusinessWorkspace.jsx'
import { CORE_BUSINESS_IDS, buildAdapterModel } from '../src/vhpms/businessSources.js'

const TODAY = '2026-11-08'
const demoSources = {
  familyAccounts: {
    access: 'ok',
    rows: [
      { fid: 12, aaid: 'AG1', product: 'Netflix', due_date: '2026-12-05', paid_status: 'Unpaid', slots_total: 5, slots_taken: 3, slot_1: 'C1', slot_2: 'C2', slot_3: 'C3', password: 'must-not-render' },
      { fid: 18, aaid: 'AG2', product: 'Apple Music', due_date: '2027-01-15', paid_status: 'Unpaid', slots_total: 5, slots_taken: 1, slot_1: 'C4' },
      { fid: 4, aaid: 'AG3', product: 'Spotify', due_date: '2026-11-06', paid_status: 'Unpaid', slots_total: 5, slots_taken: 2, slot_1: 'C5', slot_2: 'C6' },
      { fid: 9, aaid: 'AG4', product: 'Prime Video', due_date: '2026-05-24', paid_status: 'Unpaid', slots_total: 5, slots_taken: 0 },
      { fid: 21, aaid: 'AG5', product: 'Starlink', due_date: '2026-12-20', paid_status: 'Unpaid', slots_total: 1, slots_taken: 1, slot_1: 'C2' },
    ],
  },
  accountAgents: { access: 'ok', rows: [
    { aaid: 'AG1', name: 'Twaambo Banda' },
    { aaid: 'AG2', name: 'Imani Zulu' },
    { aaid: 'AG3', name: 'Mutale Phiri' },
    { aaid: 'AG4', name: 'Bupe Mwansa' },
    { aaid: 'AG5', name: 'Kondwani Banda' },
  ] },
  customers: {
    access: 'ok',
    rows: [
      { cid: 'C1', name: 'Amara Banda', phone: '0977000111', products: ['Netflix'], status: 'CONNECTED', total_spent: 1860, due_date: '2026-12-05' },
      { cid: 'C2', name: 'Lombe Phiri', phone: '0977000222', products: ['Netflix', 'Spotify'], status: 'CONNECTED', total_spent: 940, due_date: '2026-12-05' },
      { cid: 'C3', name: 'Chipo Mwale', phone: '', products: ['Netflix'], status: 'DISCONNECTED', total_spent: 220, due_date: '2026-09-01' },
      { cid: 'C4', name: 'Thabo Zulu', phone: '+260977000333', products: ['Apple Music'], status: 'CONNECTED', total_spent: 480, due_date: '2027-01-15' },
      { cid: 'C5', name: 'Natasha Bwalya', phone: '0977000444', products: ['Spotify'], status: 'CONNECTED', total_spent: 360, due_date: '2026-11-20' },
      { cid: 'C6', name: 'Kelvin Sakala', phone: '0977000555', products: ['Prime Video'], status: 'DISCONNECTED', total_spent: 150, due_date: null },
    ],
  },
  orders: {
    access: 'ok',
    rows: [
      { oid: 'O1', date: '2026-11-02', amount: 150, product: 'Netflix', months: 1, cid: 'C1', status: 'CONNECTED' },
      { oid: 'O2', date: '2026-11-08', amount: 80, product: 'Spotify', months: 1, cid: 'C2', status: 'CONNECTED' },
      { oid: 'O3', date: '2026-10-14', amount: 150, product: 'Netflix', months: 1, cid: 'C3', status: 'DISCONNECTED' },
      { oid: 'O4', date: '2026-10-20', amount: 60, product: 'Apple Music', months: 1, cid: 'C4', status: 'CONNECTED' },
      { oid: 'O5', date: '2026-09-05', amount: 45, product: 'Prime Video', months: 1, cid: 'C6', status: '' },
    ],
  },
  expenses: {
    access: 'ok',
    rows: [
      { id: 1, date: '2026-11-03', amount: 220, category: 'Netflix', status: 'Paid', payee: 'Netflix', family_account_id: 12 },
      { id: 2, date: '2026-11-04', amount: 40, category: 'Airtime', status: 'Paid', payee: 'Airtel' },
      { id: 3, date: '2026-11-06', amount: 90, category: 'Apple Music', status: 'Paid', payee: 'Apple', family_account_id: 18 },
      { id: 4, date: '2026-10-11', amount: 180, category: 'Spotify', status: 'Paid', payee: 'Spotify', family_account_id: 4 },
      { id: 5, date: '2026-10-18', amount: 75, category: 'Boost Post', status: 'Paid', payee: 'Meta' },
      { id: 6, date: '', amount: 15, category: 'Transaction fees', status: 'Paid', payee: 'Bank' },
    ],
  },
  marketing: {
    access: 'ok',
    rows: [
      { id: 1, date: '2026-12-01', channel: 'Meta', campaign: 'December renewals', hook_used: 'Renew before Friday', cta_used: 'Pay now' },
      { id: 2, date: '2026-11-01', channel: 'WhatsApp', campaign: 'Slot openings', hook_used: 'Two Netflix slots open', cta_used: 'Reply JOIN' },
      { id: 3, date: '2026-11-20', scheduled_at: '2026-11-20T10:00:00Z', channel: 'Instagram', campaign: 'Family slots', hook_used: 'Join a shared plan', post_format: 'Reel', publication_status: 'planned' },
    ],
  },
  marketingSpend: {
    access: 'ok',
    rows: [
      { id: 1, date: '2026-10-01', channel: 'Meta', campaign: 'October renewals', amount: 800, conversions: 16, cac: '' },
      { id: 2, date: '2026-11-01', channel: 'WhatsApp', campaign: 'November referrals', amount: 200, conversions: 8, cac: '' },
    ],
  },
  products: {
    access: 'ok',
    rows: [
      { id: 'p1', name: 'Netflix', category: 'streaming', is_shared_plan: true, slots_per_account: 5, price_zmw: 150, is_active: true },
      { id: 'p2', name: 'Spotify', category: 'music', is_shared_plan: true, slots_per_account: 5, price_zmw: 80, is_active: true },
      { id: 'p3', name: 'Apple Music', category: 'music', is_shared_plan: true, slots_per_account: 5, price_zmw: 70, is_active: true },
      { id: 'p4', name: 'Prime Video', category: 'streaming', is_shared_plan: true, slots_per_account: 5, price_zmw: 90, is_active: true },
      { id: 'p5', name: 'Starlink', category: 'internet', is_shared_plan: false, slots_per_account: 1, price_zmw: null, is_active: true },
    ],
  },
  bankAccounts: {
    access: 'ok',
    rows: [
      { id: 'acct-zmw', label: 'FNB current (ZMW)', bank: 'FNB Zambia', currency: 'ZMW', account_last4: '4242', opening_balance: 1500 },
      { id: 'acct-mtn', label: 'MTN mobile money', bank: 'MTN', currency: 'ZMW', account_last4: '4412', opening_balance: 250 },
      { id: 'acct-airtel', label: 'Airtel money', bank: 'Airtel', currency: 'ZMW', account_last4: '77819012', opening_balance: 80 },
      { id: 'acct-usd', label: 'First Capital Bank Dollar', bank: 'First Capital Bank', currency: 'USD', account_last4: '1907', opening_balance: 60 },
    ],
  },
  bankTransactions: {
    access: 'ok',
    rows: [
      { id: 1, account_id: 'acct-zmw', txn_date: '2026-10-15', description: 'NETFLIX.COM', reference: 'NF-0', amount: -399.75, balance: 1800, category: 've_provider_subscription', orig_amount_usd: 15.99, fx_rate: 25 },
      { id: 2, account_id: 'acct-zmw', txn_date: '2026-10-16', description: 'APPLE.COM/BILL', reference: 'AP-0', amount: -249.75, balance: 1550.25, category: 've_provider_subscription', orig_amount_usd: 9.99, fx_rate: 25 },
      { id: 3, account_id: 'acct-zmw', txn_date: '2026-11-02', description: 'NETFLIX.COM', reference: 'NF-1', amount: -399.75, balance: 1150.5, category: 've_provider_subscription', orig_amount_usd: 15.99, fx_rate: 25, family_account_id: '12', slot_no: 1 },
      { id: 4, account_id: 'acct-zmw', txn_date: '2026-11-03', description: 'APPLE.COM/BILL', reference: 'AP-1', amount: -249.75, balance: 900.75, category: 've_provider_subscription', orig_amount_usd: 9.99, fx_rate: 25 },
      { id: 5, account_id: 'acct-zmw', txn_date: '2026-11-04', description: 'STARLINK', reference: 'SL-1', amount: -800, balance: 100.75, category: 've_provider_subscription', orig_amount_usd: null, fx_rate: null },
      { id: 6, account_id: 'acct-zmw', txn_date: '2026-11-05', description: 'Transfer from savings', reference: 'IN-1', amount: 500, balance: 600.75, category: 'transfer_in', orig_amount_usd: null, fx_rate: null },
      { id: 7, account_id: 'acct-usd', txn_date: '2026-11-06', description: 'Dollar transfer', reference: 'USD-1', amount: 12, balance: 72, category: 'transfer_in', orig_amount_usd: 12, fx_rate: 25 },
    ],
  },
}
const demoBudgets = [
  { id: 'sample-budget-1', month: '2026-11-01', category: 've_provider_subscription', actual_source: 'bank', planned_zmw: 1500 },
  { id: 'sample-budget-2', month: '2026-11-01', category: 'Airtime', actual_source: 'expenses', planned_zmw: 100 },
]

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
    return 'business'
  })
  const [loginError, setLoginError] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [sources, setSources] = useState(demoSources)
  const [budgets, setBudgets] = useState(demoBudgets)
  const [menu, setMenu] = useState(false)
  const [composing, setComposing] = useState(false)
  const [activities, setActivities] = useState(() => emptyActivities())
  const businessId = new URLSearchParams(window.location.search).get('business') === 'vai' ? 'vai' : 've'
  const business = books.businesses.find((item) => item.id === businessId)
  const model = buildWorkspace(sources, TODAY)
  model.preview = true
  model.budgets = budgets
  function changeTable(table, change) {
    setSources((current) => ({ ...current, [table]: { ...current[table], rows: change(current[table].rows) } }))
  }
  const previewActions = {
    customerStatus(id, status) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, status } : row)) },
    customerProduct(id, product) { changeTable('customers', (rows) => rows.map((row) => String(row.cid) === String(id) ? { ...row, products: [...(row.products || []), product] } : row)) },
    familyPaid(id, paid_status) { changeTable('familyAccounts', (rows) => rows.map((row) => String(row.fid) === String(id) ? { ...row, paid_status } : row)) },
    productActive(id, is_active) { changeTable('products', (rows) => rows.map((row) => String(row.id) === String(id) ? { ...row, is_active } : row)) },
    fundDetails(id, values) { changeTable('bankTransactions', (rows) => rows.map((row) => String(row.id) === String(id) ? { ...row, description: values.description, category: values.category, reference: values.reference, family_account_id: values.family_account_id || null, slot_no: values.slot_no || null } : row)) },
    customer(values) { changeTable('customers', (rows) => [...rows, { cid: `demo-${crypto.randomUUID()}`, name: values.name, phone: values.phone, products: values.product ? [values.product] : [], status: values.status, due_date: values.due_date, total_spent: 0 }]) },
    family(values) { changeTable('familyAccounts', (rows) => [...rows, { fid: Math.max(0, ...rows.map((row) => Number(row.fid) || 0)) + 1, aaid: values.aaid, product: values.product, due_date: values.due_date, paid_status: 'Unpaid', slots_total: Number(values.slots_total), slots_taken: 0 }]) },
    fund(values, accounts) { const entries = fundRows(values, accounts); changeTable('bankTransactions', (rows) => { const nextId = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1; return [...rows, ...entries.map((entry, index) => ({ ...entry, id: nextId + index, balance: null }))] }) },
    account(values) { const id = `demo-${crypto.randomUUID()}`; changeTable('bankAccounts', (rows) => [...rows, { id, label: values.label, bank: values.bank, currency: values.currency, account_last4: values.account_last4, opening_balance: values.opening_balance === '' ? null : Number(values.opening_balance) }]); return { data: { id } } },
    budget(values) { setBudgets((rows) => [...rows, { id: crypto.randomUUID(), month: `${values.month}-01`, category: values.category, actual_source: values.actual_source, planned_zmw: Number(values.planned_zmw) }]) },
    post(values, file) { if (['Story', 'Reel'].includes(values.post_format) && !file) throw new Error('Attach a photo or video.'); changeTable('marketing', (rows) => [...rows, { id: crypto.randomUUID(), date: values.scheduled_at.slice(0, 10), scheduled_at: values.scheduled_at, channel: values.channel, campaign: values.campaign, hook_used: values.caption, post_format: values.post_format, publication_status: 'planned', media_path: file ? URL.createObjectURL(file) : null }]) },
  }
  if (!auth || view === 'login') return createElement(LoginScreen, { error: loginError, busy: loginBusy, previewHint: 'Use your existing VPMS username and password. The preview uses sample records; edits here are temporary.', onSubmit: async (event) => { event.preventDefault(); if (loginBusy) return; const values = Object.fromEntries(new FormData(event.currentTarget)); setLoginBusy(true); setLoginError(''); try { const result = await signIn(values.username, values.password, { createClient: (url, key) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) }); if (!result.ok) { setLoginError(result.error); return } saveSession(result.user, 'preview'); setAuth({ ...result.user, token: 'preview' }); setView('business') } finally { setLoginBusy(false) } } })
  return createElement(Shell, {
    user: auth,
    view,
    menu,
    setMenu,
    mode: 'businesses',
    books,
    businessId,
    title: view === 'activities' ? 'Activities' : view === 'profile' ? 'Profile' : business.name,
    today: '2026-11-10',
    onOpen: (id) => { setView(id); setMenu(false) },
    onLive: () => {},
    onBack: () => setView('business'),
    onBusiness: () => { setView('business'); setMenu(false) },
    onRole: () => {},
  }, businessId === 'vai'
    ? createElement(BusinessWorkspace, { business, model: vaiModel, today: TODAY })
    : view === 'profile'
    ? createElement(ProfilePage, { user: auth, onLogout: () => { clearSession(); setAuth(null); setView('login') } })
    : view === 'activities'
    ? createElement(ActivitiesBoard, { state: activities, composing, onChange: setActivities })
    : createElement(VeWorkspace, { business, model, today: TODAY, token: auth.token || '', previewActions }))
}

createRoot(document.getElementById('root')).render(createElement(Harness))
