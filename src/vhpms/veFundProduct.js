export function fundProduct(row, orders = [], products = []) {
  const known = new Map(products.map((product) => [product.name.toLowerCase(), product.name]))
  if (known.has('netflix 4khd') && !known.has('netflix')) known.set('netflix', known.get('netflix 4khd'))
  if (row.source === 'Order' || row.source === 'Expense') {
    return known.get(String(row.category || '').toLowerCase()) || 'Unassigned product'
  }
  if (row.source !== 'Bank') return 'Unassigned product'
  const direct = known.get(String(row.category || '').toLowerCase())
  if (direct) return direct
  const combo = String(row.category || '').split(/\s+\+\s+/).map((name) => known.get(name.toLowerCase())).filter(Boolean)
  if (combo.length > 1) return [...new Set(combo)].join(' + ')
  if (!row.reference) return 'Unassigned product'
  const linked = orders.filter((order) => order.reference && order.reference.toLowerCase() === row.reference.toLowerCase()
    && order.date === row.date && (!row.familyAccountId || String(order.familyAccountId) === String(row.familyAccountId)))
  const names = [...new Set(linked.map((order) => known.get(String(order.category || '').toLowerCase())).filter(Boolean))]
  return names.length ? names.join(' + ') : 'Unassigned product'
}

export function matchedFundAccount(row, bankTransactions = [], bankAccounts = []) {
  if (!row?.reference || !row?.date) return ''
  const matches = bankTransactions.filter((bank) => bank.reference && bank.reference.toLowerCase() === row.reference.toLowerCase()
    && bank.date === row.date && (row.direction === 'in' ? bank.amount > 0 : bank.amount < 0))
  const accountIds = [...new Set(matches.map((bank) => bank.accountId).filter(Boolean))]
  if (accountIds.length !== 1) return ''
  const account = bankAccounts.find((item) => item.id === accountIds[0])
  return account ? `${account.label} · matched ID` : ''
}
