function addMonth(date) {
  const [year, month, day] = date.split('-').map(Number)
  const next = new Date(Date.UTC(year, month, 1))
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()
  next.setUTCDate(Math.min(day, lastDay))
  return next.toISOString().slice(0, 10)
}

export function plannedExpenseDays(accounts, products, forecast, today) {
  const through = forecast?.through || `${Number(today.slice(0, 4)) + 1}-03-31`
  const rows = new Map()
  function add(date, category, purpose, amount, currency, account) {
    if (date < today || date > through || !(Number(amount) > 0)) return
    const entry = { id: `${date}-${category}-${purpose}-${account}`, date, category, purpose, amount: Number(amount), currency, account }
    rows.set(date, [...(rows.get(date) || []), entry])
  }
  for (const family of accounts || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(family.dueDate || '')) continue
    const price = forecast?.estimated_plan_zmw?.[family.plan] ?? products.find((product) => product.name === family.plan)?.providerCostZmw
    let date = family.dueDate
    while (date < today) date = addMonth(date)
    while (date <= through) { add(date, 'Plan subscription', `${family.plan} · F${String(family.id).padStart(3, '0')}`, price, 'ZMW', 'FNB'); date = addMonth(date) }
  }
  if (forecast) {
    for (let date = today; date <= through;) {
      add(date, 'Boost post', 'Instagram to WhatsApp · $1/day', forecast.boost_usd_per_day, 'USD', 'FCB')
      const next = new Date(`${date}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1); date = next.toISOString().slice(0, 10)
    }
    for (let year = Number(today.slice(0, 4)); year <= Number(through.slice(0, 4)); year += 1) for (let month = 1; month <= 12; month += 1) {
      const date = `${year}-${String(month).padStart(2, '0')}-01`
      for (const [category, amount] of Object.entries(forecast.estimated_monthly_zmw || {})) add(date, category, category, amount, 'ZMW', 'MTN')
    }
  }
  return rows
}
