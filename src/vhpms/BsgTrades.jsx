import { useEffect, useState } from 'react'
import { DataTable, EmptyState, Panel, Stat } from './businessPanels.jsx'
import { fetchOptionTrades, optionTradesNote, summarizeOptionTrades } from './bsgTrades.js'
import { formatAmount, formatDisplayDate } from './workspaceCharts.js'

function usd(value) {
  return value == null ? '—' : formatAmount(value, 'USD')
}

function price(value) {
  return value == null ? '—' : Number(value).toFixed(2)
}

const COLUMNS = [
  { key: 'opened', label: 'Opened', cell: (row) => (row.opened ? formatDisplayDate(row.opened) : '—') },
  { key: 'spread', label: 'SPY spread', cell: (row) => `${row.spread}${row.contracts ? ` x${row.contracts}` : ''}` },
  { key: 'expiry', label: 'Expiry', cell: (row) => (row.expiry ? formatDisplayDate(row.expiry) : '—') },
  { key: 'credit', label: 'Credit', cell: (row) => price(row.credit) },
  { key: 'status', label: 'Status', cell: (row) => <span className={`chip ${row.status === 'Open' ? 'amber' : row.pnl > 0 ? 'green' : row.pnl < 0 ? 'red' : 'na'}`}>{row.status === 'Open' ? 'Open' : row.reason || 'Closed'}</span> },
  { key: 'pnl', label: 'P/L', cell: (row) => <span className={row.pnl < 0 ? 'money-neg' : undefined}>{usd(row.pnl)}{row.pnlIsOpenMark && row.pnl != null ? ' now' : ''}</span> },
  { key: 'maxLoss', label: 'Max loss', cell: (row) => usd(row.maxLoss) },
]

export function BsgTradesView({ data }) {
  const trades = data?.trades || []
  const summary = summarizeOptionTrades(trades)
  const note = optionTradesNote(data?.access, data?.message)
  return (
    <div>
      <div className="kpi-grid">
        <Stat label="Open spreads" value={String(summary.open)} />
        <Stat label="Closed P/L (paper, USD)" value={usd(summary.pnl)} negative={summary.pnl != null && summary.pnl < 0} />
        <Stat label="Win rate" value={summary.winRate == null ? '—' : `${summary.winRate}%`} />
        <Stat label="Profit factor" value={summary.profitFactor == null ? '—' : String(summary.profitFactor)} />
      </div>
      <Panel title="SPY 2DTE put spreads (paper)" note="Paper trades only. No broker is connected. Backtest bar: profit factor 2.57 over 1 year, 2.74 over 3.5 years.">
        {trades.length ? <DataTable columns={COLUMNS} rows={trades} empty="No trades." /> : <EmptyState icon="layers" title={note || 'No options paper trades yet.'} />}
      </Panel>
    </div>
  )
}

export default function BsgTrades({ token = '', load }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let cancelled = false
    const run = load || ((accessToken) => fetchOptionTrades({ env: import.meta.env, token: accessToken }))
    run(token).then((next) => { if (!cancelled) setData(next) }).catch(() => { if (!cancelled) setData({ access: 'error', trades: [], message: '' }) })
    return () => { cancelled = true }
  }, [token, load])
  if (!data) return <p className="empty" role="status">Loading trades.</p>
  return <BsgTradesView data={data} />
}
