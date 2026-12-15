const isTransfer = (row) => (Boolean(row.transferGroup) && row.category !== 'Transaction fees') || /^(internal_transfer_out|transfer_in)$/i.test(String(row.category || ''))

export function familySummary(accounts) {
  const rows = accounts || []
  const owners = new Map()
  for (const row of rows) {
    const key = row.agentId || `family:${row.id}`
    const value = Number(row.ownerLtv)
    if (Number.isFinite(value) && row.ownerLtv != null) owners.set(key, value)
  }
  return {
    total: rows.length,
    active: rows.filter((row) => row.activity === 'Active').length,
    disabled: rows.filter((row) => row.activity === 'Inactive' || row.activity === 'Disabled').length,
    paid: rows.filter((row) => row.paidStatus === 'Paid').length,
    unpaid: rows.filter((row) => row.paidStatus === 'Unpaid').length,
    ltv: owners.size ? [...owners.values()].reduce((sum, value) => sum + value, 0) : null,
  }
}

export function fundSummary(rows) {
  const unique = []
  const keys = new Map()
  for (const row of rows || []) {
    // An order/expense and its imported bank movement may represent one payment.
    const key = row.reference && !isTransfer(row)
      ? [row.reference.toLowerCase(), row.date, row.direction, row.amount, row.currency].join('|')
      : row.id
    const previousSource = keys.get(key)
    if (previousSource && previousSource !== row.source) continue
    keys.set(key, row.source || 'record')
    unique.push(row)
  }
  const grouped = new Map()
  for (const row of unique) {
    if (!row.reference || isTransfer(row)) continue
    const key = [row.reference.toLowerCase(), row.date, row.direction, row.currency].join('|')
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(row)
  }
  const aggregatedBankDuplicates = new Set()
  for (const group of grouped.values()) {
    const bank = group.filter((row) => row.source === 'Bank')
    const source = group.filter((row) => row.source === 'Order' || row.source === 'Expense')
    const amount = (items) => items.reduce((sum, row) => sum + Number(row.amount || 0), 0)
    if (bank.length && source.length && Math.abs(amount(bank) - amount(source)) < 0.005) {
      for (const row of bank) aggregatedBankDuplicates.add(row)
    }
  }
  const buckets = { income: [], expenses: [], transfers: [] }
  for (const row of unique) if (!aggregatedBankDuplicates.has(row)) buckets[isTransfer(row) ? 'transfers' : row.direction === 'in' ? 'income' : 'expenses'].push(row)
  const amounts = (items) => items.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
  const countTransactions = (items) => new Set(items.map((row) => row.reference ? `${row.reference.toLowerCase()}|${row.date}|${row.direction}|${row.currency}` : row.id)).size
  const transferOut = buckets.transfers.filter((row) => row.direction === 'out')
  const totals = { income: amounts(buckets.income), expenses: amounts(buckets.expenses), transfers: amounts(transferOut.length ? transferOut : buckets.transfers), }
  const transferGroups = new Set(buckets.transfers.map((row) => row.transferGroup || row.reference || row.id))
  const incomeCount = countTransactions(buckets.income)
  const expenseCount = countTransactions(buckets.expenses)
  return { counts: { income: incomeCount, expenses: expenseCount, transfers: transferGroups.size, total: incomeCount + expenseCount + transferGroups.size }, totals: { ...totals, net: totals.income - totals.expenses } }
}

export function accountInsight(account) {
  if (account.balance == null) return { status: 'Review balance', reason: 'No current balance is recorded.' }
  if (account.balance < 0) return { status: 'At risk', reason: 'Recorded balance is below zero.' }
  if (account.activity === 0) return { status: 'No activity', reason: 'No transactions in the selected period.' }
  if (account.expenses > account.income) return { status: 'Watch', reason: 'Expenses exceed income in the selected period.' }
  return { status: 'Stable', reason: 'Balance is nonnegative and period income covers expenses.' }
}

export function accountDailyRows(accounts, transactions, start, end) {
  const byAccount = new Map((accounts || []).map((account) => [account.id, account]))
  const days = new Map()
  for (const row of transactions || []) {
    const account = byAccount.get(row.accountId)
    if (!account || row.date < start || row.date > end) continue
    const key = `${row.accountId}|${row.date}`
    const day = days.get(key) || { id: key, date: row.date, account: account.name, currency: account.currency, count: 0, income: 0, expenses: 0, transfers: 0 }
    day.count += 1
    if (isTransfer(row)) day.transfers += 1
    else if (row.amount >= 0) day.income += Number(row.amount) || 0
    else day.expenses += Math.abs(Number(row.amount) || 0)
    days.set(key, day)
  }
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date) || a.account.localeCompare(b.account))
}
