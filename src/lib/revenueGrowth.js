// Growth (or degrowth) of reported revenue for the selected reporting period,
// with a one-line plain explanation of how the figure is worked out.
//
// How it is worked out: actual revenue in the selected quarters, compared
// with actual revenue in the same number of quarters just before them.
// Growth = selected - previous; growth % = growth / previous x 100.
// Only real reported quarters count (actual not null, not isDemo), matching
// the Management brief totals. No figure is invented when a quarter is
// missing: the result then says why growth can't be shown.

import { QUARTERS } from './reportingPeriod.js'

function isReported(row) {
  return Boolean(row) && row.actual !== null && row.actual !== undefined && !row.isDemo
}

function joinQuarters(quarters) {
  if (quarters.length <= 1) return quarters[0] ?? ''
  return `${quarters[0]}-${quarters[quarters.length - 1]}`
}

export function revenueGrowth(rows, selectedQuarters) {
  const byQuarter = new Map(rows.map((row) => [row.quarter, row]))
  const selected = QUARTERS.filter((q) => selectedQuarters.includes(q))
  const empty = { status: 'none', change: null, percent: null, current: null, previous: null, currentLabel: joinQuarters(selected), previousLabel: '' }

  if (selected.length === 0) return empty
  if (!selected.every((q) => isReported(byQuarter.get(q)))) return { ...empty, status: 'not-reported' }

  const firstIndex = QUARTERS.indexOf(selected[0])
  const previousQuarters = QUARTERS.slice(Math.max(0, firstIndex - selected.length), firstIndex)
  if (previousQuarters.length < selected.length || !previousQuarters.every((q) => isReported(byQuarter.get(q)))) {
    return { ...empty, status: 'no-previous', previousLabel: joinQuarters(previousQuarters) }
  }

  const current = selected.reduce((sum, q) => sum + byQuarter.get(q).actual, 0)
  const previous = previousQuarters.reduce((sum, q) => sum + byQuarter.get(q).actual, 0)
  const change = current - previous
  const percent = previous > 0 ? (change / previous) * 100 : null
  return {
    status: change > 0 ? 'growth' : change < 0 ? 'degrowth' : 'flat',
    change, percent, current, previous,
    currentLabel: joinQuarters(selected),
    previousLabel: joinQuarters(previousQuarters),
  }
}

// One short line for under the figure, e.g.
// "Q2 actual K44.6M vs Q1 K10.0M: up K34.6M (+346.1%)".
export function explainRevenueGrowth(result, formatMoney) {
  const { status, currentLabel, previousLabel } = result
  if (status === 'none') return 'No period selected.'
  if (status === 'not-reported') return `${currentLabel} revenue isn't reported yet, so growth can't be worked out.`
  if (status === 'no-previous') {
    return previousLabel
      ? `${previousLabel} revenue isn't reported, so there's nothing to compare ${currentLabel} with.`
      : `${currentLabel} is the first period of the year, so there's nothing earlier to compare it with.`
  }
  const word = status === 'growth' ? 'up' : status === 'degrowth' ? 'down' : 'no change'
  const amount = status === 'flat' ? '' : ` ${formatMoney(Math.abs(result.change))}`
  const pct = result.percent === null ? '' : ` (${result.percent > 0 ? '+' : ''}${result.percent.toFixed(1)}%)`
  return `${currentLabel} actual ${formatMoney(result.current)} vs ${previousLabel} ${formatMoney(result.previous)}: ${word}${amount}${pct}`
}
