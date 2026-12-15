export const VE_FAMILY_GOAL = 999
export const VE_MONTHLY_PROFIT_GOAL = 30000
export const VE_GOAL_DEADLINE = '2027-12-31'

export function veGoalPlan(today, activeFamilies, monthlyProfit, connectedCustomers) {
  const month = String(today || '').slice(0, 7)
  if (!/^\d{4}-\d{2}$/.test(month)) return { rows: [], accountsRemaining: 0, profitGap: null, customersNeeded: null }
  const [year, number] = month.split('-').map(Number)
  const monthsLeft = Math.max(0, (2027 - year) * 12 + 12 - number)
  const accountsRemaining = Math.max(0, VE_FAMILY_GOAL - activeFamilies)
  const rows = Array.from({ length: monthsLeft + 1 }, (_, offset) => {
    const date = new Date(Date.UTC(year, number - 1 + offset, 1))
    const target = monthsLeft ? Math.ceil(activeFamilies + accountsRemaining * offset / monthsLeft) : VE_FAMILY_GOAL
    return { id: date.toISOString().slice(0, 7), month: date.toISOString().slice(0, 7), target, estimatedCustomers: activeFamilies > 0 ? Math.ceil(target * connectedCustomers / activeFamilies) : null }
  })
  const contribution = monthlyProfit != null && connectedCustomers > 0 ? monthlyProfit / connectedCustomers : null
  return {
    rows,
    accountsRemaining,
    profitGap: monthlyProfit == null ? null : Math.max(0, VE_MONTHLY_PROFIT_GOAL - monthlyProfit),
    customersNeeded: contribution > 0 ? Math.ceil(VE_MONTHLY_PROFIT_GOAL / contribution) : null,
  }
}
