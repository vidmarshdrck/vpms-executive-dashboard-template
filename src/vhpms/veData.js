import { createClient } from '@supabase/supabase-js'
import { ownerDisplayFor } from './veOwnerDisplay.js'
import { validReconciliation } from './veEvidence.js'
import { accountClosingBalance, closingBalances, projectBudget } from './bankBudget.js'
import { formatAmount } from './workspaceCharts.js'
import { slicesBy } from './books.js'
import { monthLabel } from './fundsMonth.js'
import { memberBilling } from './veMemberBilling.js'
import { customerPaymentRows } from './veCustomerLedger.js'
import { veProductName } from './veProductName.js'
import { dateInPeriod, periodBounds } from './reportingPeriod.js'
export { VE_UPCOMING } from './veUpcoming.js'

export const FAMILY_COLUMNS = 'fid,aaid,product,due_date,paid_status,slots_total,slots_taken,slot_1,slot_2,slot_3,slot_4,slot_5,email,owner_phone,whatsapp_link,activity_status'
export const CUSTOMER_COLUMNS = 'cid,name,nickname,phone,email,products,status,total_spent,due_date,date_joined,whatsapp_link,payment_transaction_id,payment_bank_transaction_id,payment_products'
export const ORDER_COLUMNS = 'oid,date,amount,product,months,cid,status,fund_account_id,transaction_id,txn_at,family_account_id,slot_no'
export const EXPENSE_COLUMNS = 'id,date,amount,category,family_account_id,status,payee,fund_account_id,transaction_id,txn_at,slot_no,months'
export const MARKETING_COLUMNS = 'id,date,channel,campaign,content_type,hook_used,cta_used,amount,impressions,clicks,conversions,cac,scheduled_at,post_format,media_path,publication_status'
export const SPEND_COLUMNS = 'id,date,channel,campaign,amount,impressions,clicks,conversions,cac'
export const PRODUCT_COLUMNS = 'id,name,category,is_shared_plan,slots_per_account,default_months,price_zmw,provider_cost_usd,is_active,activation_transaction_id,activation_bank_transaction_id'
export const BANK_ACCOUNT_COLUMNS = 'id,label,bank,currency,account_last4,opening_balance,reported_balance,cards,created_at'
export const BANK_TXN_COLUMNS = 'id,account_id,customer_id,due_at_payment,txn_date,description,reference,amount,balance,category,orig_amount_usd,fx_rate,txn_at,family_account_id,slot_no,months_paid,fx_quoted_at,fx_source,fx_evidence,transfer_group'
export const AGENT_COLUMNS = 'aaid,name,phone,email'

export const COPY = {
  signedOut: 'Sign in to see these records.',
  unconfigured: 'These records are not connected for this sign-in.',
  loading: 'Loading VE records.',
  loadError: 'Could not load these records.',
  familyEmpty: 'No family account rows were returned for this account.',
  familyBlocked: 'Family accounts are not visible to this account.',
  customersEmpty: 'No customers yet.',
  customersBlocked: 'Customer records are not visible to this account.',
  ordersBlocked: 'Order income is not visible to this account.',
  expensesEmpty: 'No expense rows were returned for this account.',
  expensesBlocked: 'Expenses are not visible to this account.',
  fundsEmpty: 'No income or expenses were returned for this account.',
  budgetEmpty: 'No expenses recorded this week.',
  budgetNote: 'Derived from recorded expenses. No separate budget is stored.',
  postsEmpty: 'No scheduled posts yet.',
  postsBlocked: 'Scheduled posts are not visible to this account.',
  cacEmpty: 'No acquisition spend recorded yet.',
  cacBlocked: 'Acquisition spend is not visible to this account.',
  activeEmpty: 'No active family accounts.',
  inactiveEmpty: 'No inactive family accounts.',
  plansEmpty: 'No plans were returned for this account.',
  bankAccountsBlocked: 'Bank accounts are not visible to this account.',
  bankTxnsBlocked: 'Bank transactions are not visible to this account.',
  bankTxnsEmpty: 'No bank transactions were returned for this account.',
  currencyEmpty: 'No account in this currency was returned.',
  bankTrailEmpty: 'No transactions match this month and filter.',
  paymentAccountsEmpty: 'No payment accounts were returned.',
  fundsPeriodEmpty: 'No transactions in this period.',
  subscriptionsEmpty: 'No subscriptions due this week.',
}

export function todayIso(now = new Date()) {
  return now.toISOString().slice(0, 10)
}

function isoDate(value) {
  const text = String(value || '')
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : ''
}

export function parseAmount(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(/,/g, ''))
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

function amountOrZero(value) {
  return parseAmount(value) ?? 0
}

function productList(value) {
  if (Array.isArray(value)) return value.map(veProductName).filter(Boolean).join(', ')
  const text = String(value || '').trim()
  return text.split(',').map(veProductName).filter(Boolean).join(', ')
}

export function accountActivity(dueDate, today) {
  const due = isoDate(dueDate)
  return due && due >= today ? 'Active' : 'Inactive'
}

export function weekStart(value) {
  const due = isoDate(value)
  if (!due) return ''
  const [year, month, day] = due.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const weekday = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - weekday + 1)
  return date.toISOString().slice(0, 10)
}

export function monthKey(value) {
  const due = isoDate(value)
  return due ? due.slice(0, 7) : ''
}

function sourceState(access, rows = [], message = '') {
  return { access, rows, message }
}

export function emptySources(access) {
  return {
    familyAccounts: sourceState(access),
    customers: sourceState(access),
    orders: sourceState(access),
    expenses: sourceState(access),
    marketing: sourceState(access),
    marketingSpend: sourceState(access),
    products: sourceState(access),
    bankAccounts: sourceState(access),
    bankTransactions: sourceState(access),
    accountAgents: sourceState(access),
    reconciliation: sourceState(access),
  }
}

export function classifyResult(result) {
  if (result?.error) {
    const code = String(result.error.code || '')
    const message = String(result.error.message || '')
    const blocked = code === '42501' || code === 'PGRST301' || /permission denied|row-level security|not authorized/i.test(message)
    return { access: blocked ? 'blocked' : 'error', rows: [], message }
  }
  const rows = Array.isArray(result?.data) ? result.data : []
  return { access: rows.length ? 'ok' : 'empty', rows, message: '' }
}

function mapCustomer(row) {
  return {
    id: String(row.cid || ''),
    name: String(row.name || '').trim() || 'Unnamed customer',
    nickname: String(row.nickname || '').trim(),
    phone: String(row.phone || '').trim(),
    email: String(row.email || '').trim(),
    whatsappLink: String(row.whatsapp_link || '').trim(),
    dueDate: isoDate(row.due_date) || 'Not dated',
    joined: isoDate(row.date_joined),
    paymentTransactionId: String(row.payment_transaction_id || ''),
    paymentBankTransactionId: row.payment_bank_transaction_id == null ? '' : String(row.payment_bank_transaction_id),
    paymentProducts: Array.isArray(row.payment_products) ? row.payment_products.map((name) => String(name).trim()).filter(Boolean) : [],
    products: productList(row.products) || 'None',
    status: String(row.status || '').trim() || 'Unspecified',
    totalSpent: amountOrZero(row.total_spent),
  }
}

// Zambian mobile numbers are stored in full, as 260 and nine digits.
// A number typed as 0977…, 977… or +260 977… becomes 260977…; other
// international numbers keep their digits; anything else is left as typed.
export function fullPhoneNumber(phone) {
  const typed = String(phone ?? '').trim()
  const compact = typed.replace(/[^\d+]/g, '')
  if (!compact) return ''
  const digits = compact.replace(/\D/g, '')
  if (compact.startsWith('+')) return digits
  if (/^260\d{9}$/.test(digits)) return digits
  if (/^0\d{9}$/.test(digits)) return `260${digits.slice(1)}`
  if (/^[579]\d{8}$/.test(digits)) return `260${digits}`
  return digits.length >= 8 ? digits : typed
}

// Shows a saved number the way it is dialled, e.g. +260 977 123 456.
export function displayPhone(phone) {
  const number = fullPhoneNumber(phone)
  if (/^260\d{9}$/.test(number)) return `+260 ${number.slice(3, 6)} ${number.slice(6, 9)} ${number.slice(9)}`
  return /^\d{8,15}$/.test(number) ? `+${number}` : number
}

export function whatsappNumber(phone) {
  const number = fullPhoneNumber(phone)
  return /^\d{8,15}$/.test(number) ? number : ''
}

export function whatsappHref(customer) {
  const number = whatsappNumber(customer?.phone)
  if (!number) return ''
  const products = String(customer.products || '').toLowerCase()
  const isCombo = products.split(',').filter((part) => part.trim()).length > 1
  const greeting = isCombo ? 'Heyy baller😏😏' : products.includes('netflix') ? 'Heyy movie lover😏😏' : products.includes('apple music') ? 'Heyy iphone user😏😏' : 'Heyy you😏😏'
  const label = isCombo ? 'Combo subscription' : products.includes('netflix') ? 'Netflix 4KHD' : products.includes('apple music') ? 'Apple Music' : products.includes('spotify') ? 'SPOTIFY' : products.includes('prime') ? 'Prime video' : customer.products || 'subscription'
  const subject = isCombo ? '*Combo subscription*' : `*${label}* subscription`
  const text = `${greeting} Just a friendly reminder that your ${subject} is due. Let’s keep your profile active and connected! 🎉`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export function customerResultMessage(query, matchCount) {
  const trimmed = String(query || '').trim()
  if (trimmed && matchCount === 0) return `No customers match "${trimmed}"`
  if (matchCount === 0) return COPY.customersEmpty
  return ''
}

export function filterCustomers(rows, { status = 'All', query = '' } = {}) {
  const terms = String(query || '').split(',').map((term) => term.trim().toLowerCase()).filter(Boolean)
  return rows.filter((row) => {
    if (status && status !== 'All' && row.status !== status) return false
    if (!terms.length) return true
    const full = fullPhoneNumber(row.phone)
    const local = /^260\d{9}$/.test(full) ? `0${full.slice(3)}` : ''
    const haystack = [row.name, row.nickname, row.phone, full, local, displayPhone(row.phone), row.products, row.id].join(' ').toLowerCase()
    return terms.some((term) => haystack.includes(term))
  })
}

function readable(access) {
  return access === 'ok' || access === 'empty'
}

export function financeSummary(income, expenses, access = {}) {
  const incomeTotal = readable(access.orders) ? income.reduce((sum, row) => sum + row.amount, 0) : null
  const expenseTotal = readable(access.expenses) ? expenses.reduce((sum, row) => sum + row.amount, 0) : null
  const surplus = incomeTotal != null && expenseTotal != null ? incomeTotal - expenseTotal : null
  return { expenses: expenseTotal, income: incomeTotal, balance: surplus, profit: surplus }
}

function financeReference(row) {
  const reference = String(row.reference || '').trim().toLowerCase()
  if (!reference) return ''
  return reference === 'cash' ? `${reference}:${row.date}` : reference
}

export function veFinanceRows(income, expenses, bankTransactions, bankAccounts, access = {}) {
  const bankReadable = readable(access.bankTransactions) && readable(access.bankAccounts)
  const currencies = new Map((bankAccounts || []).map((row) => [row.id, row.currency]))
  const ledger = bankReadable ? (bankTransactions || []).filter((row) =>
    !row.transferGroup && !/^(transfer|transfer_in|internal_transfer_out|transferring)$/i.test(row.category)
    && row.amount !== 0 && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
    && (currencies.get(row.accountId) === 'ZMW' || (currencies.get(row.accountId) === 'USD' && row.fxRate > 0))) : []
  const incomeReferences = new Set(ledger.filter((row) => row.amount > 0).map(financeReference).filter(Boolean))
  const expenseReferences = new Set(ledger.filter((row) => row.amount < 0).map(financeReference).filter(Boolean))
  const incomeRows = readable(access.orders) ? (income || []).filter((row) => !incomeReferences.has(financeReference(row))) : []
  const expenseRows = readable(access.expenses) ? (expenses || []).filter((row) => !expenseReferences.has(financeReference(row))) : []
  for (const row of ledger) {
    const amount = Math.abs(row.amount) * (currencies.get(row.accountId) === 'USD' ? row.fxRate : 1)
    const movement = { id: `bank-${row.id}`, cid: row.customerId, date: row.date, kind: row.amount > 0 ? 'income' : 'expense', title: row.description || row.category, category: row.category, amount, reference: row.reference, familyAccountId: row.familyAccountId }
    if (row.amount > 0) incomeRows.push(movement)
    else expenseRows.push(movement)
  }
  return {
    incomeRows, expenseRows,
    incomeReadable: readable(access.orders) || bankReadable,
    expenseReadable: readable(access.expenses) || bankReadable,
  }
}

export function ownerLifetimeValues(accounts, incomeRows, sourceIncome = []) {
  const familyOwner = new Map((accounts || []).map((account) => [String(account.id), account.agentId || `family:${account.id}`]))
  const customerOwners = new Map()
  for (const account of accounts || []) for (const member of account.members || []) {
    if (!customerOwners.has(member.cid)) customerOwners.set(member.cid, new Set())
    customerOwners.get(member.cid).add(account.agentId || `family:${account.id}`)
  }
  const totals = new Map()
  for (const payment of incomeRows || []) {
    if (!(Number(payment.amount) > 0)) continue
    let owner = familyOwner.get(String(payment.familyAccountId || ''))
    if (!owner && payment.reference) {
      const matchingOwners = new Set((sourceIncome || [])
        .filter((row) => financeReference(row) === financeReference(payment) && row.familyAccountId)
        .map((row) => familyOwner.get(String(row.familyAccountId))).filter(Boolean))
      if (matchingOwners.size === 1) owner = [...matchingOwners][0]
    }
    if (!owner && payment.cid && customerOwners.get(payment.cid)?.size === 1) owner = [...customerOwners.get(payment.cid)][0]
    if (owner) totals.set(owner, Math.round(((totals.get(owner) || 0) + Number(payment.amount)) * 100) / 100)
  }
  return totals
}

export function latestPayments(orders) {
  const byCustomer = new Map()
  for (const order of orders || []) {
    const cid = String(order.cid || '').trim()
    const date = /^\d{4}-\d{2}-\d{2}/.test(String(order.date || '')) ? String(order.date).slice(0, 10) : ''
    if (!cid || !date) continue
    const amount = amountOrZero(order.amount)
    const current = byCustomer.get(cid)
    if (!current || date > current.date || (date === current.date && amount > current.amount)) byCustomer.set(cid, { date, amount })
  }
  return byCustomer
}

export function personName(value) {
  const name = String(value || '').trim()
  if (!name || name.toLowerCase() === 'nan') return ''
  return name
}

function mapAccount(row, customers, today, agents, orders, bankTransactions) {
  const byId = new Map(customers.map((customer) => [customer.id, customer]))
  const members = [1, 2, 3, 4, 5].flatMap((slot) => {
    const cid = String(row[`slot_${slot}`] || '').trim()
    if (!cid) return []
    const customer = byId.get(cid)
    return [{ slot, cid, name: customer?.name || cid, ltv: customer?.totalSpent ?? null, unmatched: !customer, lastPayment: customer?.lastPayment || null, ...memberBilling(customer, String(row.product || ''), orders, bankTransactions) }]
  })
  const recordedEmail = String(row.email || agents.get(String(row.aaid || '').trim())?.email || '').trim()
  const agentId = String(row.aaid || '').trim()
  // The account agent is the family-account owner. Slot customers are members.
  // Adjust this lookup when the owner sends the connected-account list.
  const holder = personName(agents.get(agentId)?.name)
  return {
    id: String(row.fid ?? ''),
    plan: veProductName(row.product) || 'Unspecified plan',
    dueDate: isoDate(row.due_date) || 'Not dated',
    activity: ['Active', 'Inactive'].includes(row.activity_status) ? row.activity_status : accountActivity(row.due_date, today),
    activityOverride: ['Active', 'Inactive'].includes(row.activity_status) ? row.activity_status : '',
    paidStatus: String(row.paid_status || '').trim() || 'Unspecified',
    slotsTotal: Number(row.slots_total) || 0,
    slotsTaken: Number(row.slots_taken) || 0,
    email: recordedEmail.includes('@') ? recordedEmail : '',
    phone: String(row.owner_phone || agents.get(agentId)?.phone || '').trim(),
    whatsappLink: String(row.whatsapp_link || '').trim(),
    agentId,
    owner: holder || 'Not recorded',
    names: members.map((member) => member.name).join(', '),
    agent: holder,
    members,
  }
}

export function seatedCustomerIds(accounts) {
  const ids = new Set()
  for (const account of accounts || []) {
    for (const member of account.members || []) {
      const cid = String(member.cid || '').trim()
      if (cid) ids.add(cid)
    }
  }
  return ids
}

export function sumReceived(rows, { start = '', end = '', cids = null } = {}) {
  const allowed = cids ? new Set([...cids].map((id) => String(id || '').trim()).filter(Boolean)) : null
  return (rows || []).reduce((sum, row) => {
    const date = isoDate(row?.date)
    if (start && (!date || date < start)) return sum
    if (end && (!date || date > end)) return sum
    if (allowed && !allowed.has(String(row?.cid || '').trim())) return sum
    return sum + amountOrZero(row?.amount)
  }, 0)
}

export function receivedInPeriod(rows, period) {
  if (!period) return sumReceived(rows)
  const { start, end } = periodBounds(period)
  return sumReceived(rows, { start, end })
}

function mapIncome(row, customers) {
  const byId = new Map(customers.map((customer) => [customer.id, customer]))
  const cid = String(row.cid || '').trim()
  const customer = byId.get(cid)
  return {
    id: `order-${row.oid}`,
    cid,
    date: isoDate(row.date),
    kind: 'income',
    title: customer?.name || (cid ? cid : 'Order'),
    category: veProductName(row.product) || 'Unspecified',
    status: String(row.status || '').trim() || 'Unspecified',
    amount: amountOrZero(row.amount),
    accountId: String(row.fund_account_id || ''),
    reference: String(row.transaction_id || ''),
    txnAt: String(row.txn_at || ''),
    familyAccountId: String(row.family_account_id || ''),
    slot: row.slot_no == null ? null : Number(row.slot_no),
    months: row.months == null || row.months === '' ? null : Number(row.months),
  }
}

function mapExpense(row) {
  return {
    id: `expense-${row.id}`,
    date: isoDate(row.date),
    kind: 'expense',
    title: String(row.payee || '').trim() || String(row.category || '').trim() || 'Expense',
    category: String(row.category || '').trim() || 'Unspecified',
    status: String(row.status || '').trim() || 'Unspecified',
    amount: amountOrZero(row.amount),
    accountId: String(row.fund_account_id || ''),
    reference: String(row.transaction_id || ''),
    txnAt: String(row.txn_at || ''),
    slot: row.slot_no == null ? null : Number(row.slot_no),
    familyAccountId: row.family_account_id == null ? '' : String(row.family_account_id),
    months: row.months == null || row.months === '' ? null : Number(row.months),
  }
}

function mapPost(row, today) {
  const date = isoDate(row.date)
  const post = [row.campaign, row.hook_used, row.cta_used].map((item) => String(item || '').trim()).filter(Boolean).join(' · ') || 'Untitled post'
  let status = 'Recorded'
  if (row.publication_status === 'planned') status = 'Scheduled'
  else if (row.publication_status === 'published') status = 'Published'
  else if (date && date > today) status = 'Scheduled'
  else if (date && date <= today) status = 'Published'
  return {
    id: `post-${row.id}`,
    date: date || (String(row.date || '').trim() || 'Not dated'),
    channel: String(row.channel || '').trim() || 'Unspecified',
    post,
    status,
    scheduledAt: String(row.scheduled_at || ''),
    format: String(row.post_format || ''),
    mediaPath: String(row.media_path || ''),
  }
}

function mapSpend(row) {
  const spend = amountOrZero(row.amount)
  const conversions = parseAmount(row.conversions)
  const stored = String(row.cac || '').trim()
  const computed = conversions != null && conversions > 0 ? spend / conversions : null
  return {
    id: `spend-${row.id}`,
    date: isoDate(row.date) || (String(row.date || '').trim() || 'Not dated'),
    channel: String(row.channel || '').trim() || 'Unspecified',
    campaign: String(row.campaign || '').trim() || 'Unspecified',
    amount: spend,
    conversions,
    computed,
    cacLabel: stored,
  }
}

function mapBankAccount(row) {
  return {
    id: String(row.id || ''),
    label: String(row.label || '').trim() || 'Bank account',
    bank: String(row.bank || '').trim(),
    currency: String(row.currency || '').trim() || 'ZMW',
    last4: lastFourDigits(row.account_last4),
    openingBalance: parseAmount(row.opening_balance),
    reportedBalance: parseAmount(row.reported_balance),
    cards: Array.isArray(row.cards) ? row.cards : [],
  }
}

function mapBankTransaction(row) {
  return {
    id: String(row.id ?? ''),
    accountId: String(row.account_id || ''),
    customerId: String(row.customer_id || ''),
    dueAtPayment: isoDate(row.due_at_payment),
    date: isoDate(row.txn_date),
    description: String(row.description || '').trim(),
    reference: String(row.reference || '').trim(),
    amount: amountOrZero(row.amount),
    balance: parseAmount(row.balance),
    category: String(row.category || '').trim() || 'other',
    origAmountUsd: parseAmount(row.orig_amount_usd),
    fxRate: parseAmount(row.fx_rate),
    txnAt: String(row.txn_at || ''),
    familyAccountId: row.family_account_id == null ? '' : String(row.family_account_id),
    slot: row.slot_no == null ? null : Number(row.slot_no),
    fxQuotedAt: String(row.fx_quoted_at || ''),
    monthsPaid: row.months_paid == null ? null : Number(row.months_paid),
    fxSource: String(row.fx_source || ''),
    fxEvidence: String(row.fx_evidence || ''),
    transferGroup: String(row.transfer_group || ''),
  }
}

function mapProduct(row) {
  return {
    id: String(row.id || row.name || ''),
    name: veProductName(row.name) || 'Unnamed plan',
    category: String(row.category || '').trim() || 'Unspecified',
    shared: row.is_shared_plan === true,
    slots: row.slots_per_account == null ? null : Number(row.slots_per_account),
    months: row.default_months == null ? null : Number(row.default_months),
    price: parseAmount(row.price_zmw),
    providerCostUsd: parseAmount(row.provider_cost_usd),
    active: row.is_active !== false,
    activationTransactionId: String(row.activation_transaction_id || ''),
    activationBankTransactionId: row.activation_bank_transaction_id == null ? '' : String(row.activation_bank_transaction_id),
  }
}

function categoryTotals(rows) {
  const totals = new Map()
  for (const row of rows) totals.set(row.category, (totals.get(row.category) || 0) + row.amount)
  return [...totals.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
}

const MINUS = '\u2212'

export function formatK(amount) {
  if (amount == null || !Number.isFinite(Number(amount))) return '—'
  const number = Number(amount)
  const absolute = Math.abs(number)
  const digits = Number.isInteger(absolute) ? 0 : 2
  const text = absolute.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return number < 0 ? `${MINUS}K ${text}` : `K ${text}`
}

export function lastFourDigits(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 4 ? digits.slice(-4) : ''
}

export function paymentAccountName(account) {
  const name = String(account?.label || account?.bank || 'Account').replace(/\d{5,}/g, ' ').replace(/\s{2,}/g, ' ').replace(/\(\s*\)/g, '').trim()
  return name || 'Account'
}

function currentBalance(account, transactions) {
  return accountClosingBalance(account, transactions)
}

// Money accounts VE already stores for taking payment. Rows come only from
// public.ve_bank_accounts. Nothing is added when a provider name is missing.
export function paymentAccounts(bankAccounts, bankTransactions) {
  return (bankAccounts || []).map((account) => ({
    id: account.id,
    name: paymentAccountName(account),
    currency: account.currency || 'ZMW',
    last4: lastFourDigits(account.last4),
    balance: account.reportedBalance ?? currentBalance(account, bankTransactions),
    bank: account.bank,
    cards: account.cards || [],
  }))
}

export function movementDescription(title, category) {
  const name = String(title || '').trim()
  const group = String(category || '').trim()
  if (name && group && name.toLowerCase() !== group.toLowerCase()) return `${name} · ${group}`
  return name || group || 'Transaction'
}

export function fundMovements(income, expenses) {
  const rows = []
  for (const row of income || []) {
    rows.push({ id: row.id, cid: row.cid, date: row.date, description: movementDescription(row.title, row.category), direction: 'in', amount: Math.abs(Number(row.amount) || 0), months: row.months, accountId: row.accountId, category: row.category, reference: row.reference, txnAt: row.txnAt, familyAccountId: row.familyAccountId, slot: row.slot })
  }
  for (const row of expenses || []) {
    rows.push({ id: row.id, familyAccountId: row.familyAccountId, date: row.date, description: movementDescription(row.title, row.category), direction: 'out', amount: Math.abs(Number(row.amount) || 0), months: row.months, accountId: row.accountId, category: row.category, reference: row.reference, txnAt: row.txnAt, slot: row.slot })
  }
  return rows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date))
}

export function fundsInPeriod(rows, period) {
  return (rows || []).filter((row) => dateInPeriod(row.date, period))
}

export function fundsGrouped(rows) {
  const sorted = [...(rows || [])].sort((a, b) => String(b.txnAt || b.date).localeCompare(String(a.txnAt || a.date)) || String(b.id).localeCompare(String(a.id)))
  const months = []
  for (const row of sorted) {
    const key = row.date.slice(0, 7)
    let month = months.find((item) => item.month === key)
    if (!month) {
      month = { month: key, label: monthLabel(key), dates: [] }
      months.push(month)
    }
    let day = month.dates.find((item) => item.date === row.date)
    if (!day) {
      day = { date: row.date, rows: [] }
      month.dates.push(day)
    }
    day.rows.push(row)
  }
  return months
}

const BLOCKED_READ = new Set(['blocked', 'error', 'signed-out', 'unconfigured'])

// Cash already held: the same closing balance as Balance on hand, summed per currency.
export function moneySoFar(accounts, transactions, access = {}, end) {
  if (BLOCKED_READ.has(access.bankAccounts) || BLOCKED_READ.has(access.bankTransactions)) return null
  const totals = closingBalances(accounts, transactions, end)
  if (!totals.length) return ''
  return totals.map((line) => (line.currency === 'USD' ? formatAmount(line.amount, 'USD') : formatK(line.amount))).join(' · ')
}

export function customersDue(customers, period) {
  return (customers || []).filter((row) => dateInPeriod(row.dueDate, period))
}

export function activeCustomerCount(customers) {
  return (customers || []).filter((row) => /^(active|connected)$/i.test(String(row.status || '').trim())).length
}

function planPriceZmw(plan, products, budget) {
  const key = String(plan || '').trim().toLowerCase()
  if (!key) return null
  const product = (products || []).find((row) => String(row.name || '').trim().toLowerCase() === key)
  if (product?.price != null) return product.price
  const line = (budget?.lines || []).find((row) => String(row.plan || '').trim().toLowerCase() === key)
  return line?.unitZmw ?? null
}

export function weekRange(today) {
  const start = weekStart(today)
  if (!start) return null
  const end = new Date(`${start}T00:00:00Z`)
  end.setUTCDate(end.getUTCDate() + 6)
  return { start, end: end.toISOString().slice(0, 10) }
}

export function subscriptionsThisWeek(accounts, products, budget, today) {
  const range = weekRange(today)
  if (!range) return { start: '', end: '', lines: [], total: null }
  const lines = (accounts || []).filter((account) => account.dueDate >= range.start && account.dueDate <= range.end).map((account) => ({
    id: account.id,
    owner: account.owner,
    plan: account.plan,
    dueDate: account.dueDate,
    amount: planPriceZmw(account.plan, products, budget),
  })).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.plan.localeCompare(b.plan))
  const known = lines.map((line) => line.amount).filter((amount) => amount != null)
  return { ...range, lines, total: known.length ? known.reduce((sum, amount) => sum + amount, 0) : null }
}

export function weeklyBudget(expenses) {
  const weeks = new Map()
  for (const row of expenses) {
    const week = weekStart(row.date)
    if (!week) continue
    if (!weeks.has(week)) weeks.set(week, new Map())
    const categories = weeks.get(week)
    categories.set(row.category, (categories.get(row.category) || 0) + row.amount)
  }
  return [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([week, categories]) => {
    const lines = [...categories.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
    return { week, categories: lines, total: lines.reduce((sum, line) => sum + line.amount, 0) }
  })
}

export function filterFunds(income, expenses, filter) {
  const rows = filter === 'income' ? income : filter === 'expense' ? expenses : [...income, ...expenses]
  return [...rows].sort((a, b) => {
    if (!a.date && !b.date) return a.id.localeCompare(b.id)
    if (!a.date) return 1
    if (!b.date) return -1
    return b.date.localeCompare(a.date) || a.id.localeCompare(b.id)
  })
}

export function fundsByMonth(rows) {
  const buckets = new Map()
  for (const row of rows) {
    const month = monthKey(row.date) || 'Not dated'
    if (!buckets.has(month)) buckets.set(month, { month, income: 0, expense: 0 })
    buckets.get(month)[row.kind] += row.amount
  }
  return [...buckets.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export function acquisitionSummary(lines) {
  const convertible = lines.filter((line) => line.conversions != null && line.conversions > 0)
  const amount = convertible.reduce((sum, line) => sum + line.amount, 0)
  const conversions = convertible.reduce((sum, line) => sum + line.conversions, 0)
  return {
    amount: lines.reduce((sum, line) => sum + line.amount, 0),
    conversions,
    value: conversions > 0 ? amount / conversions : null,
  }
}

export function buildWorkspace(sources, today = todayIso()) {
  const customers = sources.customers.access === 'ok' ? sources.customers.rows.map(mapCustomer).sort((a, b) => a.name.localeCompare(b.name)) : []
  const payments = sources.orders.access === 'ok' ? latestPayments(sources.orders.rows) : new Map()
  for (const customer of customers) customer.lastPayment = payments.get(customer.id) || null
  const agentSource = sources.accountAgents || { access: 'empty', rows: [] }
  const agents = new Map()
  if (agentSource.access === 'ok') {
    for (const row of agentSource.rows) {
      const id = String(row.aaid || '').trim()
      const name = String(row.name || '').trim()
      if (id && name) agents.set(id, { name, phone: row.phone, email: row.email })
    }
  }
  const reconciliationSource = sources.reconciliation || { access: 'empty', rows: [] }
  const reconciliationEvent = reconciliationSource.access === 'ok'
    ? reconciliationSource.rows.filter(row => row.business_id === 'VE' && row.event === 've_family_reconciliation_v1' && row.after_value?.version === 1).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
    : null
  const reconciliation = reconciliationEvent?.after_value || null
  const displaySnapshot = ownerDisplayFor(sources, reconciliation)
  // Finance inputs stay purely source/date-derived, regardless of display evidence.
  const sourceAccounts = sources.familyAccounts.access === 'ok'
    ? sources.familyAccounts.rows.map(row => mapAccount(row, customers, today, agents, sources.orders.access === 'ok' ? sources.orders.rows : [], sources.bankTransactions?.access === 'ok' ? sources.bankTransactions.rows : [])) : []
  const sourceIds = new Set(sourceAccounts.map(account => Number(account.id)))
  const completeSource = sourceAccounts.length === 18 && sourceIds.size === 18
    && Array.from({ length: 18 }, (_, i) => i + 1).every(id => sourceIds.has(id))
  const operationalActivity = completeSource && validReconciliation(reconciliation) ? reconciliation : null
  const accounts = sourceAccounts.map(account => {
    if (displaySnapshot) return {
      ...account,
      sourceActivity: account.activity,
      activity: account.activityOverride || (displaySnapshot.active.includes(Number(account.id)) ? 'Active' : 'Inactive'),
      activitySource: `Owner-confirmed · 14/11/2026 · Display only (v${displaySnapshot.version}) · Date-derived: ${account.activity}`,
    }
    const confirmed = operationalActivity?.confirmed_activity?.[account.id]
    const preserved = operationalActivity?.preserved_activity?.[account.id]
    return {
      ...account,
      sourceActivity: account.activity,
      activity: account.activityOverride || (['Active', 'Inactive'].includes(confirmed) ? confirmed : ['Active', 'Inactive'].includes(preserved) ? preserved : account.activity),
      activitySource: ['Active', 'Inactive'].includes(confirmed) ? `Owner-confirmed · ${operationalActivity.as_of}` : 'Preserved · not owner-confirmed',
    }
  })
  const activeAccounts = accounts.filter((account) => account.activity === 'Active').sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const inactiveAccounts = accounts.filter((account) => account.activity === 'Inactive').sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const income = sources.orders.access === 'ok' ? sources.orders.rows.map((row) => mapIncome(row, customers)) : []
  const expenses = sources.expenses.access === 'ok' ? sources.expenses.rows.map(mapExpense) : []
  const posts = sources.marketing.access === 'ok' ? sources.marketing.rows.map((row) => mapPost(row, today)) : []
  const spend = sources.marketingSpend.access === 'ok' ? sources.marketingSpend.rows.map(mapSpend) : []
  const products = sources.products.access === 'ok' ? sources.products.rows.map(mapProduct).sort((a, b) => a.name.localeCompare(b.name)) : []
  const bankSource = sources.bankAccounts || { access: 'empty', rows: [] }
  const bankTxnSource = sources.bankTransactions || { access: 'empty', rows: [] }
  const bankAccounts = bankSource.access === 'ok' ? bankSource.rows.map(mapBankAccount).sort((a, b) => a.currency.localeCompare(b.currency) || a.label.localeCompare(b.label)) : []
  const bankTransactions = bankTxnSource.access === 'ok' ? bankTxnSource.rows.map(mapBankTransaction) : []
  for (const customer of customers) {
    const paymentsForCustomer = customerPaymentRows(customer, income, bankTransactions, customers, products)
    const recorded = paymentsForCustomer.reduce((sum, row) => sum + row.amount, 0)
    customer.totalSpent = Math.max(customer.totalSpent, Math.round(recorded * 100) / 100)
    const latest = paymentsForCustomer[0]
    if (latest) {
      const samePayment = paymentsForCustomer.filter((row) => row.paidDate === latest.paidDate && row.reference === latest.reference)
      const amount = samePayment.reduce((sum, row) => sum + row.amount, 0)
      if (!customer.lastPayment || latest.paidDate > customer.lastPayment.date) customer.lastPayment = { date: latest.paidDate, amount }
    }
  }
  for (const account of accounts) for (const member of account.members) member.ltv = customers.find((customer) => customer.id === member.cid)?.totalSpent ?? member.ltv
  const financeRows = veFinanceRows(income, expenses, bankTransactions, bankAccounts, {
    orders: sources.orders.access, expenses: sources.expenses.access,
    bankTransactions: bankTxnSource.access, bankAccounts: bankSource.access,
  })
  const ownerLtv = ownerLifetimeValues(accounts, financeRows.incomeRows, income)
  for (const account of accounts) account.ownerLtv = ownerLtv.get(account.agentId || `family:${account.id}`) ?? null
  const connected = new Set(accounts.flatMap((account) => account.members.map((member) => member.cid)))
  return {
    today,
    displaySnapshot,
    reconciliation,
    reconciliationAccess: reconciliationSource.access,
    reconciliationEventId: reconciliationEvent?.id || null,
    access: {
      familyAccounts: sources.familyAccounts.access,
      customers: sources.customers.access,
      orders: sources.orders.access,
      expenses: sources.expenses.access,
      marketing: sources.marketing.access,
      marketingSpend: sources.marketingSpend.access,
      products: sources.products.access,
      bankAccounts: bankSource.access,
      bankTransactions: bankTxnSource.access,
    },
    accounts,
    accountAgents: [...agents].map(([id, agent]) => ({ id, ...agent })),
    activeAccounts,
    inactiveAccounts,
    customers,
    income,
    expenses,
    posts,
    spend,
    products,
    bankAccounts,
    bankTransactions,
    financeRows,
    // Display activity must not silently rewrite the existing finance projection.
    budget: projectBudget({ activeAccounts: sourceAccounts.filter(account => account.activity === 'Active'), transactions: bankTransactions }),
    weeks: weeklyBudget(expenses),
    incomeCategories: categoryTotals(income),
    expenseCategories: categoryTotals(expenses),
    acquisition: acquisitionSummary(spend),
    overview: {
      accounts: accounts.length,
      active: activeAccounts.length,
      inactive: inactiveAccounts.length,
      connected: connected.size,
      openSlots: accounts.reduce((sum, account) => sum + Math.max(account.slotsTotal - account.members.length, 0), 0),
      finance: financeSummary(financeRows.incomeRows, financeRows.expenseRows, { orders: financeRows.incomeReadable ? 'ok' : 'blocked', expenses: financeRows.expenseReadable ? 'ok' : 'blocked' }),
    },
    slices: {
      income: slicesBy(income.map((row) => ({ group: row.category, amount: row.amount })), 'group'),
      expenses: slicesBy(expenses.map((row) => ({ group: row.category, amount: row.amount })), 'group'),
    },
  }
}

export function createVeClient(env = {}, token = '', factory = createClient) {
  const url = String(env.VITE_SUPABASE_URL || '').trim()
  const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()
  if (!url || !key || !token) return null
  return factory(url, key, {
    accessToken: async () => token,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}

function scopedFrom(client, schema, table) {
  const scoped = schema !== 'public' && typeof client.schema === 'function' ? client.schema(schema) : client
  return scoped.from(table)
}

export async function readScopedTable(client, schema, table, columns, orderColumn, filters = []) {
  const pageSize = 1000
  const rows = []
  for (let from = 0; from < 5000; from += pageSize) {
    let query
    try {
      query = scopedFrom(client, schema, table).select(columns)
      for (const filter of filters) {
        if (filter?.op === 'eq' && typeof query.eq === 'function') query = query.eq(filter.column, filter.value)
      }
      query = query.order(orderColumn, { ascending: true })
    } catch (error) {
      return classifyResult({ data: null, error: { message: error instanceof Error ? error.message : 'Could not query records.' } })
    }
    const result = typeof query.range === 'function' ? await query.range(from, from + pageSize - 1) : await query
    const classified = classifyResult(result)
    if (classified.access === 'blocked' || classified.access === 'error') return classified
    rows.push(...classified.rows)
    if (typeof query.range !== 'function' || classified.rows.length < pageSize) {
      return { access: rows.length ? 'ok' : 'empty', rows, message: '' }
    }
  }
  return { access: 'error', rows: [], message: 'Result limit reached.' }
}

function readTable(client, schema, table, columns, orderColumn) {
  return readScopedTable(client, schema, table, columns, orderColumn)
}

export async function fetchVeWorkspace({ env = {}, token = '', today = todayIso(), createClient: factory = createClient, onPartial } = {}) {
  if (!token) return buildWorkspace(emptySources('signed-out'), today)
  const client = createVeClient(env, token, factory)
  if (!client) return buildWorkspace(emptySources('unconfigured'), today)
  const requests = [
    readTable(client, 'public', 'family_accounts', FAMILY_COLUMNS, 'fid'),
    readTable(client, 'public', 'customers', CUSTOMER_COLUMNS, 'name'),
    readTable(client, 'public', 'orders', ORDER_COLUMNS, 'date'),
    readTable(client, 'public', 'expenses', EXPENSE_COLUMNS, 'date'),
    readTable(client, 'public', 'marketing', MARKETING_COLUMNS, 'date'),
    readTable(client, 'public', 'marketing_spend', SPEND_COLUMNS, 'date'),
    readTable(client, 've', 'products', PRODUCT_COLUMNS, 'name'),
    readTable(client, 'public', 've_bank_accounts', BANK_ACCOUNT_COLUMNS, 'label'),
    readTable(client, 'public', 've_bank_transactions', BANK_TXN_COLUMNS, 'txn_date'),
    readTable(client, 'public', 'account_agents', AGENT_COLUMNS, 'name'),
    readScopedTable(client, 'public', 'vhpms_activities', 'id,business_id,task_id,event,after_value,created_at', 'created_at', [{ op: 'eq', column: 'business_id', value: 'VE' }, { op: 'eq', column: 'event', value: 've_family_reconciliation_v1' }]),
  ]
  const coreIndices = [0, 1, 2, 3, 6, 7, 8, 9]
  const [familyAccounts, customers, orders, expenses, products, bankAccounts, bankTransactions, accountAgents] = await Promise.all(coreIndices.map((index) => requests[index]))
  if (onPartial) {
    const pending = emptySources('loading')
    onPartial(buildWorkspace({ ...pending, familyAccounts, customers, orders, expenses, products, bankAccounts, bankTransactions, accountAgents }, today))
  }
  const [marketing, marketingSpend, reconciliation] = await Promise.all([requests[4], requests[5], requests[10]])
  return buildWorkspace({ familyAccounts, customers, orders, expenses, marketing, marketingSpend, products, bankAccounts, bankTransactions, accountAgents, reconciliation }, today)
}
