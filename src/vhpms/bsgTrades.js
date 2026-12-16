import { COPY, createVeClient, readScopedTable } from './veData.js'

// Paper trades from the SPY 2DTE put spread scanner
// (vidmarholdings: Agents/Specialist Agents/boaz_finance.agent/options_bots/spy_2dte).
// Kept apart from boaz.paper_trades (TTrades forex) so the cohorts never mix.
// The boaz schema is not exposed to the API, so this reads the view
// public.boaz_options_paper_trades (security invoker: the table's RLS still applies).
export const OPTIONS_TRADES_TABLE = { schema: 'public', table: 'boaz_options_paper_trades' }

export const OPTIONS_TRADE_COLUMNS = [
  'id', 'trade_ref', 'strategy', 'mode', 'status', 'open_ts', 'expiry',
  'short_strike', 'long_strike', 'contracts', 'entry_credit', 'max_loss',
  'take_profit_debit', 'last_mark', 'last_mark_ts', 'exit_ts', 'exit_debit',
  'exit_reason', 'fees', 'pnl', 'result',
].join(',')

const REASONS = {
  TAKE_PROFIT: 'Take profit',
  TIME_EXIT: 'Time exit',
  EXPIRED: 'Expired',
  MANUAL: 'Closed by hand',
}

function number(value) {
  if (value == null || value === '') return null
  const out = Number(value)
  return Number.isFinite(out) ? out : null
}

function day(value) {
  const text = String(value || '')
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : ''
}

export function mapOptionTrade(row) {
  const contracts = number(row.contracts) || 0
  const credit = number(row.entry_credit)
  const mark = number(row.last_mark)
  const status = String(row.status || '').toUpperCase() === 'CLOSED' ? 'Closed' : 'Open'
  const pnl = status === 'Closed'
    ? number(row.pnl)
    : credit != null && mark != null ? Math.round((credit - mark) * 100 * contracts * 100) / 100 : null
  const short = number(row.short_strike)
  const long = number(row.long_strike)
  return {
    id: String(row.id || row.trade_ref || ''),
    ref: String(row.trade_ref || ''),
    status,
    opened: day(row.open_ts),
    expiry: day(row.expiry),
    closed: day(row.exit_ts),
    spread: short != null && long != null ? `${short}/${long} put` : '',
    contracts,
    credit,
    exitDebit: number(row.exit_debit),
    maxLoss: number(row.max_loss),
    pnl,
    pnlIsOpenMark: status === 'Open',
    result: String(row.result || ''),
    reason: REASONS[String(row.exit_reason || '').toUpperCase()] || '',
  }
}

export function summarizeOptionTrades(trades) {
  const closed = trades.filter((trade) => trade.status === 'Closed' && trade.pnl != null)
  const wins = closed.filter((trade) => trade.pnl > 0)
  const losses = closed.filter((trade) => trade.pnl < 0)
  const grossWin = wins.reduce((sum, trade) => sum + trade.pnl, 0)
  const grossLoss = losses.reduce((sum, trade) => sum + trade.pnl, 0)
  return {
    open: trades.filter((trade) => trade.status === 'Open').length,
    closed: closed.length,
    pnl: closed.length ? Math.round(closed.reduce((sum, trade) => sum + trade.pnl, 0) * 100) / 100 : null,
    winRate: closed.length ? Math.round((wins.length / closed.length) * 1000) / 10 : null,
    profitFactor: losses.length ? Math.round((grossWin / Math.abs(grossLoss)) * 100) / 100 : null,
  }
}

export function sortOptionTrades(trades) {
  return [...trades].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'Open' ? -1 : 1
    return (b.opened || '').localeCompare(a.opened || '')
  })
}

export function optionTradesNote(access, message = '') {
  if (access === 'signed-out') return COPY.signedOut
  if (access === 'unconfigured') return COPY.unconfigured
  if (access === 'blocked') return 'Options paper trades are not visible to this account.'
  if (access === 'error') return message ? `Could not load options paper trades. ${message}` : 'Could not load options paper trades.'
  if (access === 'empty') return 'No options paper trades yet. The SPY 2DTE scanner opens at most one a day at 10:15 New York time.'
  return ''
}

export async function fetchOptionTrades({ env = {}, token = '', createClient: factory } = {}) {
  if (!token) return { access: 'signed-out', trades: [], message: '' }
  const client = createVeClient(env, token, factory)
  if (!client) return { access: 'unconfigured', trades: [], message: '' }
  const result = await readScopedTable(client, OPTIONS_TRADES_TABLE.schema, OPTIONS_TRADES_TABLE.table, OPTIONS_TRADE_COLUMNS, 'open_ts')
  return { access: result.access, trades: sortOptionTrades(result.rows.map(mapOptionTrade)), message: result.message || '' }
}
