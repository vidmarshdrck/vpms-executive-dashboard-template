import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { emptyBooks } from './books.js'
import { emptyActivities } from './activities.js'
import { findAccount } from './directory.js'
import { COPY, buildWorkspace } from './veData.js'
import { CORE_BUSINESS_IDS, buildAdapterModel } from './businessSources.js'
import { EMPTY } from './workspaceCharts.js'

const bundle = await build({
  stdin: { contents: "export { BusinessHome } from './src/vhpms/BusinessHome.jsx'\nexport { default as BusinessWorkspace } from './src/vhpms/BusinessWorkspace.jsx'\nexport { default as VeWorkspace, FamilyModal, SearchField } from './src/vhpms/VeWorkspace.jsx'\nexport { AddCustomer, AddFamilyAccount, FundTransactionFields } from './src/vhpms/VeActionForms.jsx'\nexport { default as ActivitiesBoard } from './src/vhpms/ActivitiesBoard.jsx'\nexport { default as Shell } from './src/vhpms/Shell.jsx'\nexport { ReportingPeriodProvider, TimeframePopover } from './src/vhpms/TimeframePopover.jsx'", resolveDir: process.cwd() },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  packages: 'external',
  loader: { '.css': 'empty' },
})
const { createRequire } = await import('node:module')
const require = createRequire(import.meta.url)
const code = bundle.outputFiles[0].text.replace(/from "(@?[a-z][a-z0-9@/.-]*)"/g, (_, name) => {
  if (name.startsWith('react') || name.startsWith('@supabase/') || name === 'lucide-react') return `from "file://${require.resolve(name)}"`
  return `from "${name}"`
})
const { BusinessHome, BusinessWorkspace, VeWorkspace, FamilyModal, SearchField, AddCustomer, AddFamilyAccount, FundTransactionFields, ActivitiesBoard, Shell, ReportingPeriodProvider, TimeframePopover } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)

const TODAY = '2026-11-08'
const SECRET = 'super-secret-value'

function workspaceModel() {
  return buildWorkspace({
    familyAccounts: { access: 'ok', rows: [
      { fid: 7, aaid: 'AG1', product: 'Netflix', due_date: '2026-12-05', paid_status: 'Unpaid', slots_total: 5, slots_taken: 1, slot_1: 'C1', password: SECRET },
      { fid: 8, product: 'Spotify', due_date: '2026-04-05', paid_status: 'Unpaid', slots_total: 5, slots_taken: 0 },
    ] },
    accountAgents: { access: 'ok', rows: [{ aaid: 'AG1', name: 'Twaambo Banda' }] },
    customers: { access: 'ok', rows: [
      { cid: 'C1', name: 'Amara Banda', phone: '0977000111', products: ['Netflix'], status: 'CONNECTED', total_spent: 1500, due_date: '2026-12-01' },
      { cid: 'C2', name: 'Lombe Phiri', phone: '', products: ['Spotify'], status: 'DISCONNECTED', total_spent: 40, due_date: '2026-04-01' },
    ] },
    orders: { access: 'ok', rows: [{ oid: 'O1', date: '2026-11-08', amount: 120, product: 'Netflix', months: 1, cid: 'C1', status: 'CONNECTED' }] },
    expenses: { access: 'ok', rows: [{ id: 4, date: '2026-11-04', amount: 30, category: 'Airtime', status: 'Paid', payee: 'Airtel' }] },
    marketing: { access: 'ok', rows: [{ id: 3, date: '2026-12-01', channel: 'Meta', campaign: 'December renewals', hook_used: 'Renew before Friday', cta_used: '' }] },
    marketingSpend: { access: 'ok', rows: [{ id: 1, date: '2026-10-01', channel: 'Meta', campaign: 'October', amount: 200, conversions: 4, cac: '' }] },
    products: { access: 'ok', rows: [{ id: 'p1', name: 'Netflix', category: 'streaming', is_shared_plan: true, slots_per_account: 5, price_zmw: null, is_active: true }] },
    bankAccounts: { access: 'ok', rows: [
      { id: 'acct-1', label: 'FNB Lifestart Student (ZMW)', bank: 'FNB Zambia', currency: 'ZMW', account_last4: '1583', opening_balance: 488.7 },
    ] },
    bankTransactions: { access: 'ok', rows: [
      { id: 1, account_id: 'acct-1', txn_date: '2026-11-04', description: 'NETFLIX.COM', reference: 'NF1', amount: -399.75, balance: 88.95, category: 've_provider_subscription', orig_amount_usd: 15.99, fx_rate: 25 },
      { id: 2, account_id: 'acct-1', txn_date: '2026-11-08', description: 'Transfer in', reference: 'IN1', amount: 200, balance: 288.95, category: 'transfer_in' },
    ] },
  }, TODAY)
}

function renderWorkspace(model) {
  return renderToStaticMarkup(createElement(VeWorkspace, { business: { id: 've', name: 'Vidmar Entertainment (VE)' }, model, today: TODAY }))
}

test('VE page headings place actions beside descriptions and Funds uses icon view controls', () => {
  const html = renderToStaticMarkup(createElement(VeWorkspace, { business: { id: 've', name: 'Vidmar Entertainment (VE)' }, model: workspaceModel(), today: TODAY, token: 'preview' }))
  assert.match(html, /<header class="ve-page-header"><div><h1>Customers<\/h1>[\s\S]*?Add customer<\/button><\/header>/)
  assert.match(html, /<header class="ve-page-header"><div><h1>Family accounts<\/h1>[\s\S]*?Add family account<\/button><\/header>/)
  assert.match(html, /aria-label="Table view"[^>]*><svg/)
  assert.match(html, /aria-label="Calendar view"[^>]*><svg/)
  assert.match(html, /aria-label="Table view"[^>]*aria-pressed="true"/)
  assert.match(html, /aria-label="Calendar view"[^>]*aria-pressed="false"/)
  assert.doesNotMatch(html, />Table<\/button>|>Calendar<\/button>|K [\d,.]+ expected/)
})

test('funds opens in table view and shows the original multi-month payment', () => {
  const model = workspaceModel()
  model.income[0].months = 2
  const html = renderWorkspace(model)
  assert.match(html, /<th class="num">Months<\/th>/)
  assert.match(html, /<td class="num">2<\/td>/)
  assert.match(html, /K 120\.00/)
  assert.equal(model.income[0].amount, 120)
  assert.doesNotMatch(html, /ve-calendar-grid/)
})

test('family, funds, and fund-account pages show requested summaries and insights', () => {
  const html = renderWorkspace(workspaceModel())
  assert.match(html, /aria-label="Family account summary"/)
  assert.match(html, /<div class="stat-desc">Due \/ unpaid<\/div>/)
  assert.match(html, /<option value="Inactive">Disabled<\/option>/)
  assert.match(html, /aria-label="Transaction summary/)
  assert.match(html, /<div class="stat-desc">Transfers<\/div>/)
  assert.match(html, /<div class="stat-desc">Net amount remaining<\/div>/)
  assert.match(html, /<h2>Fund account performance<\/h2>/)
  assert.match(html, /<h2>Account insights<\/h2>/)
  assert.match(html, /<h2>Income and expense mix<\/h2>/)
  assert.doesNotMatch(html, /USD account performance/)
})

test('Funds uses one summary when a USD transfer is present', () => {
  const model = workspaceModel()
  model.bankAccounts.push({ id: 'acct-usd', label: 'FCB', bank: 'First Capital Bank', currency: 'USD' })
  model.bankTransactions.push({ id: 'usd-1', accountId: 'acct-usd', date: TODAY, description: 'USD transfer', reference: 'TEST-TRANSFER', amount: 12, category: 'transfer_in', transferGroup: 'group-1' })
  const html = renderWorkspace(model)
  assert.equal((html.match(/aria-label="Transaction summary for /g) || []).length, 1)
  assert.doesNotMatch(html, /aria-label="USD transaction summary/)
  assert.match(html, /\$12\.00[\s\S]*?Transfers/)
  assert.match(html, /Net amount remaining[\s\S]*?\$12\.00/)
})

test('VE entry forms expose owner search, email and the account flow controls', () => {
  const model = workspaceModel()
  const props = { token: 'preview', model, onCreated: () => {}, open: true, onClose: () => {}, previewActions: {} }
  const customer = renderToStaticMarkup(createElement(AddCustomer, props))
  assert.match(customer, /name="email"/)
  assert.doesNotMatch(customer, /name="due_date"|name="date_joined"|name="status"/)
  assert.match(customer, /Products of interest/)
  assert.match(customer, /Save contact details as a lead/)
  const family = renderToStaticMarkup(createElement(AddFamilyAccount, props))
  assert.match(family, /Start typing an owner name/)
  assert.doesNotMatch(family, /Existing account owner/)
  const fund = renderToStaticMarkup(createElement(FundTransactionFields, { model }))
  for (const label of ['Expense', 'Income', 'Transfer', 'Transaction ID']) assert.match(fund, new RegExp(label))
  assert.doesNotMatch(fund, /Available slot/)
  assert.match(fund, /Months covered<input [^>]*name="months_paid"[^>]*value="2"/)
  const expenseFund = renderToStaticMarkup(createElement(FundTransactionFields, { model, initial: { direction: 'expense', monthsPaid: 3 } }))
  assert.match(expenseFund, /Months covered<input [^>]*name="months_paid"[^>]*value="3"/)
  assert.doesNotMatch(expenseFund, /name="family_account_id"/)
  const productExpense = renderToStaticMarkup(createElement(FundTransactionFields, { model, initial: { direction: 'expense', category: 'Netflix 4KHD' } }))
  assert.match(productExpense, /name="family_account_id"/)
  assert.doesNotMatch(expenseFund, /name="slot_no"/)
  const transferFund = renderToStaticMarkup(createElement(FundTransactionFields, { model, initial: { direction: 'transfer' } }))
  assert.doesNotMatch(transferFund, /name="family_account_id"|name="slot_no"/)
  assert.match(fund, /type="datetime-local"/)
  assert.doesNotMatch(fund, /name="description"/)
})

test('family popup marks the selected customer and plan table shows monthly pricing', () => {
  const model = workspaceModel()
  model.products[0].price = 100
  model.products[0].months = 2
  model.products.push({ id: 'p2', name: 'Super Duolingo', category: 'Education', slots: 5, price: 50, months: 3, active: true })
  const modal = renderToStaticMarkup(createElement(FamilyModal, { account: model.accounts[0], highlightCustomerId: 'C1', onClose: () => {} }))
  assert.match(modal, /ve-highlight-member/)
  assert.match(modal, /Amara Banda/)
  const page = renderToStaticMarkup(createElement(VeWorkspace, { business: { id: 've', name: 'Vidmar Entertainment (VE)' }, model, today: TODAY, token: 'preview' }))
  assert.match(page, /Price \/ month/)
  assert.match(page, /<th class="num">Minimum 2 months<\/th>/)
  assert.match(page, /<td class="num">K 200\.00<\/td>/)
  assert.match(page, /<td>Super Duolingo<\/td>[\s\S]*?<td class="num">K 50\.00<\/td><td class="num">K 100\.00<\/td><td class="num">K 150\.00<\/td>/)
  assert.doesNotMatch(page, /K 200\.00 · 2 months/)
  assert.match(page, /Price \/ 3 months/)
  assert.match(page, /Status for Netflix 4KHD: Active\. Click to change\./)
})

test('family slot editor identifies the selected family for removal', () => {
  const model = workspaceModel()
  const account = model.accounts.find((row) => row.plan === 'Netflix 4KHD')
  const otherNetflix = { ...account, id: '9', owner: 'Other owner', members: [], slotsTaken: 0 }
  const html = renderToStaticMarkup(createElement(FamilyModal, { account, accounts: [...model.accounts, otherNetflix], onMove: () => {}, onClose: () => {} }))
  assert.match(html, /class="vh-modal ve-family-modal"/)
  assert.match(html, /aria-label="Transfer Amara Banda to another Netflix 4KHD family"/)
  assert.match(html, /aria-label="Remove Amara Banda from family F007"/)
  assert.match(html, /aria-expanded="false"/)
  assert.match(html, /Use the arrows to transfer/)
})

test('customer names open profiles and VE tabs expose a moving underline', () => {
  const page = renderWorkspace(workspaceModel())
  assert.match(page, /class="ve-cell-edit ve-customer-name" aria-haspopup="dialog"[^>]*>Amara Banda/)
  assert.match(page, /class="slide-tabs has-sliding-indicator"/)
  assert.match(page, /class="slide-tab-indicator" aria-hidden="true"/)
})

test('customer table starts with CID and keeps colored status chips beside icon filters', () => {
  const html = renderToStaticMarkup(createElement(VeWorkspace, { business: { id: 've', name: 'Vidmar Entertainment' }, model: workspaceModel(), today: TODAY, token: 'preview' }))
  const header = html.match(/<div class="ve-customer-table"><div class="tbl-scroll"><table class="data"><thead><tr>([\s\S]*?)<\/tr>/)?.[1]
  assert.ok(header)
  assert.match(header.replace(/<[^>]*>/g, ''), /^CIDName/)
  assert.match(html, /aria-label="Filter customers by status"/)
  assert.match(html, /aria-label="Show connected customers"/)
  assert.match(html, /aria-label="Show disconnected customers"/)
  assert.doesNotMatch(html, /All statuses|ve-status-switch/)
  assert.match(html, /class="chip green"[^>]*>CONNECTED<\/button>/)
  assert.match(html, /class="chip amber"[^>]*>DISCONNECTED<\/button>/)
  assert.match(html, /ve-product-netflix-4khd/)
})

function renderHome(id = 've', books = emptyBooks()) {
  return renderToStaticMarkup(createElement(BusinessHome, { books, businessId: id, onChange: () => { throw new Error('read only') } }))
}

test('the VE pages render mapped records', () => {
  const html = renderWorkspace(workspaceModel())
  for (const title of ['Overview', 'Customers', 'Family Accounts', 'Funds', 'Fund Accounts', 'Budgets', 'Marketing']) {
    assert.match(html, new RegExp(`<span>${title}</span></button>`))
  }
  assert.match(html, /Account owner/)
  const familyHeader = html.match(/<div class="family-table"><div class="tbl-scroll"><table class="data"><thead><tr>([\s\S]*?)<\/tr>/)?.[1]
  assert.ok(familyHeader)
  assert.match(familyHeader.replace(/<[^>]*>/g, ''), /^Family IDAccount ownerEmailLTVPlan/)
  assert.doesNotMatch(familyHeader, /Owner ID|Owner LTV/)
  assert.match(html, /F007/)
  assert.doesNotMatch(html, /Account \/ Names/)
  assert.doesNotMatch(html, /Activity evidence/)
  assert.doesNotMatch(html, />FID</)
  assert.match(html, /Amara Banda/)
  assert.match(html, /aria-haspopup="dialog"[^>]*>Amara Banda<\/button>/)
  assert.match(html, /Twaambo Banda/)
  assert.doesNotMatch(html, /Same as owner/)
  assert.match(html, /5 Dec 2026/)
  assert.match(html, /record-title/)
  assert.match(html, />Streaming</)
  assert.doesNotMatch(html, />streaming</)
  assert.match(html, /Account paid/)
  assert.doesNotMatch(html, /Paid status/)
  assert.match(html, /aria-label="Slots for Twaambo Banda, 1\/5"/)
  assert.match(html, />1\/5</)
  assert.doesNotMatch(html, /1 of 5/)
  assert.doesNotMatch(html, /Received · Oct – Dec 2026/)
  assert.match(html, /Active accounts/)
  assert.doesNotMatch(html, /Accounts ready to activate/)
  assert.match(html, /Active customers/)
  assert.match(html, /Money so far/)
  assert.match(html, /Customers due/)
  assert.match(html, /K 288\.95<\/div><div class="stat-desc">Money so far · ZMW/)
  assert.match(html, /Money so far · USD/)
  assert.match(html, /class="chip green">CONNECTED/)
  assert.match(html, /class="chip amber">DISCONNECTED/)
  assert.match(readFileSync(new URL('./veWorkspace.css', import.meta.url), 'utf8'), /month-strip \{ grid-template-columns: 1fr/)
  assert.match(readFileSync(new URL('./veWorkspace.css', import.meta.url), 'utf8'), /nth-child\(5\) \{ grid-column: 1 \/ -1/)
  assert.match(html, /ve-search/)
  assert.match(html, /aria-label="Clear search"/)
  assert.match(readFileSync(new URL('./veWorkspace.css', import.meta.url), 'utf8'), /border-color:\s*#1454c0/)
  assert.match(readFileSync(new URL('./veWorkspace.css', import.meta.url), 'utf8'), /aria-hidden="true"/)
  assert.doesNotMatch(html, /Vidmar Holdings · VE/)
  assert.doesNotMatch(html, /Activity evidence|Source: owner instruction|actual Boaz|Display only/)
  assert.doesNotMatch(html, /role="dialog"/)
  const dialog = renderToStaticMarkup(createElement(FamilyModal, {
    account: {
      id: '7', owner: 'Amara Banda', plan: 'Netflix', slotsTaken: 2, slotsTotal: 5,
      members: [
        { slot: 1, cid: 'C1', name: 'Amara Banda', dueDate: '2027-03-08', paidProducts: ['Netflix', 'Spotify'], monthsPaid: 4, comboDiscount: 20 },
        { slot: 2, cid: 'C2', name: 'Lombe Phiri', dueDate: 'Not dated', paidProducts: [], monthsPaid: null, comboDiscount: 0 },
      ],
    },
    onClose: () => {},
  }))
  assert.match(dialog, /role="dialog"/)
  assert.match(dialog, /family-modal-title/)
  assert.match(dialog, /Family ID F007 · Owner Amara Banda · 2 of 5 slots/)
  assert.match(dialog, /Lombe Phiri/)
  assert.match(dialog, /No payment recorded/)
  assert.match(dialog, /8 Mar 2027/)
  assert.match(dialog, /Netflix \+ Spotify/)
  assert.match(dialog, /4 months/)
  assert.match(dialog, /class="num"/)
  assert.match(dialog, /K 20\.00/)
  assert.doesNotMatch(dialog, /Last payment/)
  assert.match(html, />Email</)
  assert.doesNotMatch(html, /aria-label="Email not recorded"/)
  assert.match(html, /Finances/)
  assert.match(html, /aria-label="Month strip"/)
  assert.match(html, /Expenses by category/)
  assert.match(html, /Daily income &(?:amp;)? expense/)
  assert.match(html, /aria-label="By account"/)
  assert.match(html, /1583/)
  assert.match(html, /Next renewal/)
  assert.match(html, /5 Dec 2026/)
  assert.match(html, /Connected/)
  assert.doesNotMatch(html, /Expenses by category ranking|Status ranking/)
  assert.match(html, /aria-label="Operations"/)
  assert.match(html, /aria-label="Clients"/)
  assert.match(html, /LTV/)
  assert.doesNotMatch(html, /Balance on hand/)
  assert.match(html, /−K 309\.75<\/div><div class="stat-desc">Profit generated/)
  assert.match(html, /Profit generated/)
  assert.match(html, /K 120\.00/)
  assert.match(html, /K 30\.00/)
  assert.match(html, /K 1,500\.00/)
  assert.match(html, /ve-customer-cards/)
  assert.match(html, /Last payment 8 Nov 2026 · K 120\.00/)
  assert.match(readFileSync(new URL('./veWorkspace.css', import.meta.url), 'utf8'), /max-width: 600px[\s\S]*ve-customer-table \{ display: none/)
  assert.doesNotMatch(html, /ZMW \d/)
  assert.match(html, /aria-label="Search customers"/)
  assert.match(html, /aria-label="Filter customers by status"/)
  assert.match(html, /WhatsApp<\/button>/)
  assert.doesNotMatch(html, /disabled="">WhatsApp/)
  assert.doesNotMatch(html, />Password</)
  assert.match(html, /NF1/)
  assert.match(html, /Amara Banda/)
  assert.match(html, /<th class="num">Months<\/th>/)
  assert.match(html, new RegExp(`${'\u2212'}K 30\\.00`))
  assert.doesNotMatch(html, /class="ve-dir"/)
  assert.doesNotMatch(html, /Expense overview|Income flow|Funds calendar|Account analysis|Weekly expense budget/)
  assert.match(html, /Last payment/)
  assert.match(html, /FNB Lifestart Student \(ZMW\)/)
  assert.match(html, /aria-label="Fund accounts"/)
  assert.match(html, /K 288\.95/)
  assert.doesNotMatch(html, /No USD account was returned|No ZMW account was returned/)
  assert.match(html, /aria-label="Search transactions"/)
  assert.doesNotMatch(html, /The tiles are the totals|Where this comes from|Active means the due date/)
  assert.match(html, /No subscriptions due this week/)
  assert.match(html, /December renewals/)
  assert.match(html, /No scheduled posts yet|December renewals/)
  assert.match(html, /CAC/)
  assert.match(html, /K 50\.00/)
  assert.match(html, /Powered by/)
  assert.equal(html.includes('Vidmar Holdings'), false)
  assert.equal(html.includes(SECRET), false)
  assert.equal(html.slice(html.lastIndexOf('page-footer')).includes('Vidmar Holdings'), false)
  assert.doesNotMatch(html, /type="submit"|>Save<|>Delete</)
  assert.equal(/\b(draft|demo|sample|placeholder|coming soon)\b/i.test(html.replace(/\splaceholder="[^"]*"/gi, '')), false)
})

test('empty and blocked pages use finished copy', () => {
  const empty = buildWorkspace({
    familyAccounts: { access: 'empty', rows: [] },
    customers: { access: 'blocked', rows: [] },
    orders: { access: 'blocked', rows: [] },
    expenses: { access: 'empty', rows: [] },
    marketing: { access: 'empty', rows: [] },
    marketingSpend: { access: 'blocked', rows: [] },
    products: { access: 'ok', rows: [] },
  }, TODAY)
  const html = renderWorkspace(empty)
  assert.match(html, new RegExp(COPY.familyEmpty))
  assert.doesNotMatch(html, /Received · Oct – Dec 2026/)
  assert.match(html, /class="stat-num">—</)
  assert.match(html, new RegExp(COPY.customersBlocked))
  assert.match(html, new RegExp(COPY.ordersBlocked))
  assert.match(html, /Record income and expenses to follow VE for this period/)
  assert.match(html, /Schedule a post to plan VE marketing/)
  assert.match(html, new RegExp(COPY.cacBlocked))
  assert.match(html, /Money so far · ZMW/)
  assert.match(html, /No payment accounts were returned/)
  const blockedBank = renderWorkspace(buildWorkspace({
    familyAccounts: { access: 'empty', rows: [] },
    customers: { access: 'empty', rows: [] },
    orders: { access: 'empty', rows: [] },
    expenses: { access: 'empty', rows: [] },
    marketing: { access: 'empty', rows: [] },
    marketingSpend: { access: 'empty', rows: [] },
    products: { access: 'empty', rows: [] },
    bankAccounts: { access: 'blocked', rows: [], message: 'permission denied' },
    bankTransactions: { access: 'blocked', rows: [], message: 'permission denied' },
  }, TODAY))
  assert.match(blockedBank, /Bank accounts are not visible to this account/)
  assert.match(blockedBank, /Bank transactions are not visible to this account/)
  assert.doesNotMatch(blockedBank, /No bank account connected/)
  assert.doesNotMatch(html, /No USD account was returned|No ZMW account was returned/)
  assert.match(html, /No subscriptions due this week/)
  assert.equal(/\b(draft|demo|sample|placeholder|coming soon|will appear here)\b/i.test(html), false)
})

test('funds follow the header reporting period and a filled search can be cleared', () => {
  const november = renderToStaticMarkup(createElement(ReportingPeriodProvider, { userId: 'period-nov', today: TODAY }, createElement(VeWorkspace, {
    business: { id: 've', name: 'Vidmar Entertainment (VE)' }, model: workspaceModel(), today: TODAY,
  })))
  const store = new Map([['vhpms-reporting-period:period-sep', JSON.stringify({ year: 2026, from: 9, to: 9 })]])
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  }
  let september = ''
  try {
    september = renderToStaticMarkup(createElement(ReportingPeriodProvider, { userId: 'period-sep', today: TODAY }, createElement(VeWorkspace, {
      business: { id: 've', name: 'Vidmar Entertainment (VE)' }, model: workspaceModel(), today: TODAY,
    })))
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
  assert.match(november, /NF1/)
  assert.match(november, /<th class="num">Months<\/th>/)
  assert.match(september, /No transactions in this period/)
  assert.doesNotMatch(september, /NF1/)
  assert.doesNotMatch(september, /\+K 120\.00/)
  const filled = renderToStaticMarkup(createElement(SearchField, { id: 've-customer-search', label: 'Search customers', value: 'Amara', onChange: () => {} }))
  assert.match(filled, /class="ve-search-clear"(?! hidden)/)
  assert.match(filled, /value="Amara"/)
})

test('VE ignores planner entries and every live business uses the same four pages', () => {
  const books = emptyBooks()
  books.entries = [
    { id: 'planner', businessId: 've', kind: 'income', title: 'Planner income must not appear', group: 'Local', amount: 10, date: '2026-11-08', status: 'Pending' },
    { id: 'other', businessId: 'vai', kind: 'income', title: 'Other business must not leak', group: 'Local', amount: 999, date: '2026-11-08', status: 'Pending' },
  ]
  const ve = renderHome('ve', books)
  assert.match(ve, /<span>Marketing<\/span><\/button>/)
  assert.match(ve, new RegExp(COPY.signedOut))
  assert.doesNotMatch(ve, /Planner income must not appear|Other business must not leak/)
  for (const id of ['vai', 'rez', 'bsg', 'vt', 'eunique', 'digital']) {
    const html = renderHome(id, books)
    for (const tab of ['Overview', 'Funds', 'Marketing', 'Budget']) assert.match(html, new RegExp(`<span>${tab}</span></button>`))
    assert.doesNotMatch(html, /<span>Expenses<\/span><\/button>|<span>Income<\/span><\/button>|<span>Counts<\/span><\/button>/)
    assert.doesNotMatch(html, /Planner income must not appear|Other business must not leak|type="submit"/)
    assert.doesNotMatch(html, /No data connected yet|coming soon|placeholder|draft|demo/i)
    assert.match(html, /No expense budget set|No marketing recorded|No finances recorded|No operations recorded/)
    assert.doesNotMatch(html, /will appear here/)
    assert.match(html, /Powered by/)
  }
})

test('the shared template paints stubbed rows and a finished empty state', () => {
  const filled = buildAdapterModel('vai', {
    [`finance.invoices.${CORE_BUSINESS_IDS.vai}`]: { access: 'ok', rows: [{ id: 'i1', invoice_number: 'VAI-1', client_name: 'Acme', issue_date: '2026-11-02', due_date: '2026-11-20', total: '2500.00', status: 'sent' }], message: '' },
    'vai.clients': { access: 'ok', rows: [{ id: 'c1', business_name: 'Acme', status: 'active', start_date: '2026-09-01' }], message: '' },
    'vai.prospects': { access: 'empty', rows: [], message: '' },
    'vai.contracts': { access: 'ok', rows: [{ id: 'k1', title: 'Support', status: 'active', end_date: '2026-11-18', monthly_value_zmw: 400 }], message: '' },
    'vai.services': { access: 'empty', rows: [], message: '' },
    [`pms.tasks.${CORE_BUSINESS_IDS.vai}`]: { access: 'empty', rows: [], message: '' },
    [`pms.projects.${CORE_BUSINESS_IDS.vai}`]: { access: 'empty', rows: [], message: '' },
  }, TODAY)
  const html = renderToStaticMarkup(createElement(BusinessWorkspace, { business: { id: 'vai', name: 'Vidmar AI (VAI)', code: 'VAI' }, model: filled, today: TODAY }))
  assert.match(html, /aria-label="Finances"/)
  assert.match(html, /aria-label="Operations"/)
  assert.match(html, /aria-label="Clients"/)
  assert.match(html, /aria-label="Month strip"/)
  assert.match(html, /Daily income &(?:amp;)? expense/)
  assert.match(html, /ZMW 2,500\.00/)
  assert.match(html, /Acme/)
  assert.match(html, /status-pill/)
  assert.match(html, />Active</)
  assert.match(html, new RegExp(EMPTY.budget.title))
  assert.match(html, /Set a budget to track VAI spending against it/)
  assert.doesNotMatch(html, /From a VAI expense table/)
  assert.match(html, new RegExp(EMPTY.marketing.title))
  assert.doesNotMatch(html, /will appear here|No data connected yet|coming soon|placeholder|\bdemo\b|\bdraft\b/i)
  const empty = renderToStaticMarkup(createElement(BusinessWorkspace, {
    business: { id: 'vt', name: 'Vidmar Transport (VT)', code: 'VT' },
    model: buildAdapterModel('vt', {}, TODAY),
    today: TODAY,
  }))
  for (const item of [EMPTY.finances, EMPTY.operations, EMPTY.clients, EMPTY.funds, EMPTY.marketing, EMPTY.budget]) {
    assert.match(empty, new RegExp(item.title))
  }
  assert.match(empty, /Record income and expenses to follow VT for this period/)
  assert.match(empty, /Set a budget to track VT spending against it/)
  assert.doesNotMatch(empty, /will appear here|ZMW 0\.00|No data connected yet|1234/)
  assert.match(empty, /Powered by/)
})

test('activities, inbox, and sms stay on their own screens', () => {
  const data = readFileSync(new URL('./veData.js', import.meta.url), 'utf8')
  assert.equal(data.includes('Vidmar Holdings'), false)
  const activities = renderToStaticMarkup(createElement(ActivitiesBoard, { state: emptyActivities(), onChange: () => {} }))
  assert.match(activities, /Add task/)
  assert.match(activities, /slide-tabs-action/)
  assert.match(activities, /id="new-activity"/)
  assert.match(activities, /hidden=""| hidden/)
  assert.match(activities, /Save activity/)
  assert.match(activities, /Cancel/)
  assert.match(activities, /Save initiative/)
  assert.match(activities, /Save task force item/)
  const shell = renderToStaticMarkup(createElement(Shell, {
    user: findAccount('shadrickvidmar'), view: 'activities', menu: false, setMenu: () => {}, mode: 'businesses', books: emptyBooks(), businessId: 've', title: 'Activities',
    onOpen: () => {}, onLive: () => {}, onBack: () => {}, onBusiness: () => {}, onRole: () => {},
    }, createElement('p', null, 'Activities body')))
  assert.doesNotMatch(shell, /side-user-name/)
  assert.doesNotMatch(shell, /Select reporting period/)
  const businessShell = renderToStaticMarkup(createElement(Shell, {
    user: findAccount('shadrickvidmar'), view: 'business', menu: false, setMenu: () => {}, mode: 'businesses', books: emptyBooks(), businessId: 've', title: 'Vidmar Entertainment (VE)', today: '2026-11-10',
    onOpen: () => {}, onLive: () => {}, onBack: () => {}, onBusiness: () => {}, onRole: () => {},
  }, createElement('p', null, 'Business body')))
  assert.match(businessShell, /lucide-hexagon/)
  assert.doesNotMatch(businessShell, /fill="#2563EB"/)
  assert.match(businessShell, /Select reporting period/)
  assert.match(businessShell, /Oct – Dec 2026/)
  assert.match(businessShell, /<details class="hod-header-popover hod-timeframe-popover">/)
  assert.doesNotMatch(businessShell, /hod-timeframe-popover" open/)
  const openPeriod = renderToStaticMarkup(createElement(TimeframePopover, { pageTitle: 'Vidmar Entertainment (VE)', today: '2026-11-10', initiallyOpen: true }))
  assert.match(openPeriod, /hod-timeframe-popover" open/)
  assert.match(openPeriod, /Reporting period · Vidmar Entertainment \(VE\)/)
  assert.match(openPeriod, /M16 3v4M8 3v4M3 11h18/)
  assert.match(openPeriod, /m6 9 6 6 6-6/)
  assert.match(openPeriod, /name="period_from"/)
  assert.match(openPeriod, /name="period_to"/)
  assert.match(openPeriod, /name="period_year"/)
  assert.match(openPeriod, /<option[^>]*>Jan<\/option>/)
  assert.match(openPeriod, /<option[^>]*>Dec<\/option>/)
  assert.match(openPeriod, />2025</)
  assert.match(openPeriod, />2026</)
  assert.match(openPeriod, />2027</)
  assert.match(openPeriod, /data-cancel-period/)
  assert.match(openPeriod, />Cancel</)
  assert.match(openPeriod, /btn btn-primary/)
  assert.match(openPeriod, />Apply</)
  assert.equal(readFileSync(new URL('./Shell.jsx', import.meta.url), 'utf8').includes('onLogout'), false)
  assert.match(readFileSync(new URL('./Vhpms.jsx', import.meta.url), 'utf8'), /LIVE_VIEWS = new Set\(\[[^\]]*profile/)
  assert.match(shell, /aria-label="Current role"/)
  assert.match(shell, /aria-label="Profile"/)
  assert.match(shell, /aria-label="Collapse sidebar"/)
  assert.match(shell, /aria-controls="sidebar"/)
  assert.match(shell, /aria-expanded="true"/)
  const board = readFileSync(new URL('./ActivitiesBoard.jsx', import.meta.url), 'utf8')
  assert.equal(board.includes('VeWorkspace'), false)
  assert.equal(board.includes('family_accounts'), false)
  for (const name of ['InboxSms.jsx', 'activities.js', 'sms.js', 'smsClient.js']) {
    const source = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')
    assert.equal(source.includes('VeWorkspace'), false)
    assert.equal(source.includes('ve-workspace'), false)
    assert.equal(source.includes('family_accounts'), false)
    assert.equal(source.includes('Add task'), false)
  }
})

test('the sign-in slideshow stays sharp and the credentials card is frosted', () => {
  const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8')
  const slides = css.slice(css.indexOf('.vh-app .login-slides {'), css.indexOf('.vh-app .login-layout'))
  const card = css.slice(css.indexOf('.vh-app .login-card {'), css.indexOf('.vh-app .password-field'))
  assert.match(css, /\.login-slides img[\s\S]*object-fit: cover/)
  assert.match(css, /-webkit-backdrop-filter: blur\(5px\)/)
  assert.match(css, /backdrop-filter: blur\(5px\)/)
  assert.equal(css.includes('blur(18px)'), false)
  assert.equal(css.includes('blur(28px)'), false)
  assert.equal(css.includes('saturate(140%)'), false)
  assert.equal(css.includes('scale(1.12)'), false)
  assert.equal(css.includes('inset: -12%'), false)
  assert.equal(/blur\(/.test(slides), false)
  assert.match(card, /min-height: 100vh/)
  assert.match(card, /min-height: 100dvh/)
  assert.match(card, /border-radius: 0/)
  assert.match(card, /@supports \(\(-webkit-backdrop-filter: blur\(1px\)\) or \(backdrop-filter: blur\(1px\)\)\)/)
  assert.match(card, /background:\s*rgba\(240,\s*245,\s*252,\s*0\.42\)/)
  assert.equal(card.includes('rgba(16, 24, 32, 0.72)'), false)
  assert.equal(css.includes('margin: 16px 16px calc(env(safe-area-inset-bottom) + 16px)'), false)
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\) max\(420px, 38\.2vw\)/)
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*\.vh-app \.login-layout \{ grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(css, /\.login-card \.login-brand \{ justify-content: flex-start; margin-bottom: 40px;/)
  assert.match(css, /\.login-markets-shade \{[^}]*rgba\(11,\s*18,\s*32,\s*0\.07\)/)
  assert.match(css, /img\.is-transport \{ object-position: right center; transform: scale\(1\.11\); transform-origin: right center; \}/)
  const shell = readFileSync(new URL('./Shell.jsx', import.meta.url), 'utf8')
  const login = shell.slice(shell.indexOf('export function LoginScreen'), shell.indexOf('function NavButton'))
  assert.equal(login.includes('vh-submark-on-light'), false)
  assert.equal(/\blogin-mark\b/.test(login), false)
  assert.match(login, />VPMS</)
  assert.equal(login.includes('>VHPMS<'), false)
  assert.match(login, /Performance Management System/)
  assert.equal(login.includes('brand-eyebrow'), false)
  assert.equal(login.includes('hexagon'), false)
  assert.equal(login.includes('brand-sub'), false)
})
