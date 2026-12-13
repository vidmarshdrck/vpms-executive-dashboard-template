export const VAI_BUSINESS_ID = '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25'
export const DEAL_STATUSES = ['Prospecting', 'Qualified', 'Quoted', 'Negotiation', 'Closed won', 'Closed lost', 'On hold']
export const DELIVERY_STATUSES = ['Not started', 'Building', 'User testing', 'Ready for rollout', 'Deploying', 'Delivered', 'On hold']
export const VPMS_TIERS = ['Core', 'Growth', 'Advanced', 'Enterprise', 'Strategic']
const ISO_CURRENCIES = new Set(Intl.supportedValuesOf('currency'))
export const PRICING_PROPOSALS = [
  { tier: 'Core', min_zmw: 25000, max_zmw: 49999 },
  { tier: 'Growth', min_zmw: 50000, max_zmw: 99999 },
  { tier: 'Advanced', min_zmw: 100000, max_zmw: 249999 },
  { tier: 'Enterprise', min_zmw: 250000, max_zmw: 499999 },
  { tier: 'Strategic', min_zmw: 500000, max_zmw: null },
]

const REQUIRED = ['client_name', 'deal_status', 'delivery_status']
const DATES = ['close_date', 'delivered_on', 'target_go_live', 'build_milestone', 'testing_milestone', 'signoff_milestone', 'rollout_milestone']
const NUMBERS = ['closed_amount', 'quoted_amount', 'deposit_received', 'headcount', 'active_customers']
const TEXT = ['client_name', 'vpms_tier', 'next_step', 'country', 'notes', 'integrations', 'client_id', 'prospect_id']

export function optionalNumber(value, label) {
  if (value === '' || value == null) return null
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be zero or greater.`)
  return number
}

export function validateDeal(input, links = {}) {
  const row = { business_id: VAI_BUSINESS_ID }
  for (const key of REQUIRED) row[key] = String(input[key] || '').trim()
  if (!row.client_name) throw new Error('Enter the client or prospect name.')
  if (!DEAL_STATUSES.includes(row.deal_status)) throw new Error('Choose a deal status.')
  if (!DELIVERY_STATUSES.includes(row.delivery_status)) throw new Error('Choose a delivery status.')
  for (const key of TEXT) row[key] = String(input[key] || '').trim() || null
  row.client_name = String(input.client_name).trim()
  if (row.vpms_tier && !VPMS_TIERS.includes(row.vpms_tier)) throw new Error('Choose a VPMS tier.')
  row.currency = String(input.currency || '').trim().toUpperCase() || null
  if (row.currency && !ISO_CURRENCIES.has(row.currency)) throw new Error('Use a valid ISO currency code.')
  for (const key of NUMBERS) row[key] = optionalNumber(input[key], key.replaceAll('_', ' '))
  if (row.headcount != null && !Number.isInteger(row.headcount)) throw new Error('Headcount must be a whole number.')
  if (row.active_customers != null && !Number.isInteger(row.active_customers)) throw new Error('Active customers must be a whole number.')
  for (const key of DATES) {
    const value = String(input[key] || '').trim()
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${key.replaceAll('_', ' ')} must be a date.`)
    row[key] = value || null
  }
  if (row.deal_status === 'Closed won' && (row.closed_amount == null || !row.currency || !row.close_date)) throw new Error('Closed won needs a final amount, currency and close date.')
  if (row.delivery_status === 'Delivered' && !row.delivered_on) throw new Error('Delivered needs the actual delivery date.')
  if ((row.quoted_amount != null || row.deposit_received != null || row.closed_amount != null) && !row.currency) throw new Error('Choose the agreed billing currency for amounts.')
  if (row.client_id && row.prospect_id) throw new Error('Link a deal to a client or a prospect, not both.')
  if (row.client_id && links.clients && !links.clients.some((item) => item.id === row.client_id)) throw new Error('Choose an existing VAI client.')
  if (row.prospect_id && links.prospects && !links.prospects.some((item) => item.id === row.prospect_id)) throw new Error('Choose an existing VAI prospect.')
  return row
}

export function validatePricing(input) {
  const tier = String(input.tier || '')
  if (!VPMS_TIERS.includes(tier)) throw new Error('Choose a VPMS tier.')
  const min_zmw = optionalNumber(input.min_zmw, 'Minimum ZMW')
  const max_zmw = optionalNumber(input.max_zmw, 'Maximum ZMW')
  if (min_zmw == null || (max_zmw != null && max_zmw < min_zmw)) throw new Error('Enter a valid proposed ZMW band.')
  const deposit_pct = optionalNumber(input.deposit_pct, 'Deposit percent')
  if (deposit_pct == null || deposit_pct > 100) throw new Error('Deposit percent must be between 0 and 100.')
  const days = {}
  for (const key of ['build_days', 'testing_days', 'rollout_days']) {
    const value = optionalNumber(input[key], key.replaceAll('_', ' '))
    if (value == null || !Number.isInteger(value)) throw new Error(`${key.replaceAll('_', ' ')} must be a whole number.`)
    days[key] = value
  }
  return { tier, min_zmw, max_zmw, deposit_pct, ...days, is_proposal: true }
}

export function proposedPricing(rows = []) {
  return PRICING_PROPOSALS.map((proposal) => rows.find((row) => row.tier === proposal.tier) || { ...proposal, deposit_pct: 40, build_days: 30, testing_days: 60, rollout_days: 30, is_proposal: true, unsaved: true })
}

export function depositDue(deal, pricing) {
  const amount = deal.closed_amount ?? deal.quoted_amount
  if (amount == null || !deal.currency) return null
  return Math.round(Number(amount) * Number(pricing?.deposit_pct ?? 40)) / 100
}

export function totalsByCurrency(rows, field = 'closed_amount') {
  const totals = new Map()
  for (const row of rows) {
    if (row[field] == null || !row.currency) continue
    totals.set(row.currency, (totals.get(row.currency) || 0) + Number(row[field]))
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b))
}

export function dealInPeriod(row, period, view) {
  const date = view === 'delivery' ? (row.delivered_on || row.target_go_live || row.created_at) : (row.close_date || row.created_at)
  return Boolean(date && date.slice(0, 10) >= period.start && date.slice(0, 10) <= period.end)
}

export function quickView(rows, selected) {
  if (selected === 'closed') return rows.filter((row) => row.deal_status === 'Closed won')
  if (selected === 'delivery') return rows.filter((row) => row.deal_status === 'Closed won' && !['Not started', 'Delivered'].includes(row.delivery_status))
  if (selected === 'delivered') return rows.filter((row) => row.delivery_status === 'Delivered')
  return rows
}

export function displayDealDate(value) {
  const text = String(value || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '—'
  const [year, month, day] = text.split('-').map(Number)
  return `${day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month - 1]} ${year}`
}

export function displayDealMoney(value, currency) {
  if (value == null || !currency) return '—'
  return `${currency} ${Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
