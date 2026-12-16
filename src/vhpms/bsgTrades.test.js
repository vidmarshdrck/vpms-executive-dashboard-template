import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchOptionTrades, mapOptionTrade, optionTradesNote, sortOptionTrades, summarizeOptionTrades } from './bsgTrades.js'

const OPEN = { id: 'a', trade_ref: 'SPY-2DTE-2026-12-17-580-578', status: 'OPEN', open_ts: '2026-12-17T15:16:00+00:00', expiry: '2026-12-21', short_strike: 580, long_strike: 578, contracts: 10, entry_credit: 0.11, max_loss: 1916, last_mark: 0.05 }
const WIN = { id: 'b', trade_ref: 'SPY-2DTE-2026-12-08-575-573', status: 'CLOSED', open_ts: '2026-12-08T15:16:00+00:00', expiry: '2026-12-10', short_strike: 575, long_strike: 573, contracts: 10, entry_credit: 0.1, exit_debit: 0.04, exit_reason: 'TAKE_PROFIT', pnl: 34, result: 'WIN', exit_ts: '2026-12-09T16:00:00+00:00' }
const LOSS = { ...WIN, id: 'c', trade_ref: 'x', open_ts: '2026-12-01T15:16:00+00:00', exit_reason: 'TIME_EXIT', pnl: -700, result: 'LOSS' }

test('an open spread shows its paper mark as P/L now', () => {
  const trade = mapOptionTrade(OPEN)
  assert.equal(trade.status, 'Open')
  assert.equal(trade.spread, '580/578 put')
  assert.equal(trade.pnl, 60)
  assert.equal(trade.pnlIsOpenMark, true)
})

test('closed trades give win rate, profit factor and P/L; open ones are left out', () => {
  const trades = [OPEN, WIN, LOSS].map(mapOptionTrade)
  const summary = summarizeOptionTrades(trades)
  assert.deepEqual(summary, { open: 1, closed: 2, pnl: -666, winRate: 50, profitFactor: 0.05 })
  assert.equal(mapOptionTrade(WIN).reason, 'Take profit')
})

test('no closed trades means no made-up figures', () => {
  assert.deepEqual(summarizeOptionTrades([mapOptionTrade(OPEN)]), { open: 1, closed: 0, pnl: null, winRate: null, profitFactor: null })
})

test('open trades sort first, then newest', () => {
  const sorted = sortOptionTrades([LOSS, WIN, OPEN].map(mapOptionTrade))
  assert.deepEqual(sorted.map((trade) => trade.id), ['a', 'b', 'c'])
})

test('reads the public.boaz_options_paper_trades view with the session token', async () => {
  const calls = []
  const query = {
    select(columns) { calls.push(['select', columns]); return this },
    order(column) { calls.push(['order', column]); return this },
    range() { return Promise.resolve({ data: [WIN, OPEN], error: null }) },
  }
  const client = {
    schema(name) { calls.push(['schema', name]); return this },
    from(table) { calls.push(['from', table]); return query },
  }
  const env = { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'pk' }
  const out = await fetchOptionTrades({ env, token: 't', createClient: () => client })
  assert.equal(out.access, 'ok')
  assert.deepEqual(out.trades.map((trade) => trade.id), ['a', 'b'])
  assert.deepEqual(calls[0], ['from', 'boaz_options_paper_trades'])
  assert.ok(!calls.some(([kind]) => kind === 'schema'))
})

test('signed out, unconnected and empty states say so plainly', async () => {
  assert.equal((await fetchOptionTrades({ token: '' })).access, 'signed-out')
  assert.equal((await fetchOptionTrades({ token: 't', env: {} })).access, 'unconfigured')
  assert.match(optionTradesNote('empty'), /No options paper trades yet/)
  assert.match(optionTradesNote('blocked'), /not visible/)
})
