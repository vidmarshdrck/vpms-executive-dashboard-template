import test from 'node:test'
import assert from 'node:assert/strict'
import { revenueGrowth, explainRevenueGrowth } from './revenueGrowth.js'

const money = (v) => `K${(v / 1000000).toFixed(1)}M`
const rows = [
  { quarter: 'Q1', target: -12000000, actual: 10000000 },
  { quarter: 'Q2', target: 18160000, actual: 44610000 },
  { quarter: 'Q3', target: 20339200, actual: 49963200, isDemo: true },
  { quarter: 'Q4', target: 22169728, actual: 54459888, isDemo: true },
]

test('growth compares the selected quarter with the quarter before it', () => {
  const r = revenueGrowth(rows, ['Q2'])
  assert.equal(r.status, 'growth')
  assert.equal(r.change, 34610000)
  assert.equal(r.percent.toFixed(1), '346.1')
  assert.equal(explainRevenueGrowth(r, money), 'Q2 actual K44.6M vs Q1 K10.0M: up K34.6M (+346.1%)')
})

test('degrowth is shown as down with a negative percent', () => {
  const r = revenueGrowth([{ quarter: 'Q1', actual: 20 }, { quarter: 'Q2', actual: 15 }], ['Q2'])
  assert.equal(r.status, 'degrowth')
  assert.equal(explainRevenueGrowth(r, (v) => `K${v}`), 'Q2 actual K15 vs Q1 K20: down K5 (-25.0%)')
})

test('demo quarters are not reported, so no figure is invented', () => {
  assert.equal(revenueGrowth(rows, ['Q4']).status, 'not-reported')
  assert.match(explainRevenueGrowth(revenueGrowth(rows, ['Q3']), money), /isn't reported yet/)
})

test('the first quarter of the year has nothing to compare with', () => {
  const r = revenueGrowth(rows, ['Q1'])
  assert.equal(r.status, 'no-previous')
  assert.match(explainRevenueGrowth(r, money), /first period of the year/)
})
