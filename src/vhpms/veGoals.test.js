import test from 'node:test'
import assert from 'node:assert/strict'
import { veGoalPlan } from './veGoals.js'

test('family target ramps to 999 by December 2027', () => {
  const plan = veGoalPlan('2026-12-05', 24, 1200, 12)
  assert.equal(plan.rows.at(-1).month, '2027-12')
  assert.equal(plan.rows.at(-1).target, 999)
  assert.equal(plan.customersNeeded, 300)
})
