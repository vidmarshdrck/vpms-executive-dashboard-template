export function nextCustomerId(customers) {
  const used = new Set((customers || []).map((row) => String(row.cid || row.id || '').toUpperCase()))
  for (let number = 1; number <= 999; number += 1) {
    const id = `V${String(number).padStart(3, '0')}`
    if (!used.has(id)) return id
  }
  throw new Error('All V001–V999 customer IDs are in use.')
}

export function recentUnclaimedIncome(transactions, customers, today, days = 30, allowCustomerId = '') {
  const cutoff = new Date(`${today}T00:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - days)
  const minimum = cutoff.toISOString().slice(0, 10)
  const claimed = new Set((customers || []).flatMap((row) => [row.paymentBankTransactionId || row.payment_bank_transaction_id, ...(row.claimedPaymentIds || row.claimed_payment_ids || [])]).filter(Boolean).map(String))
  return (transactions || []).filter((row) => Number(row.amount) > 0
    && !/^(transfer_in|internal_transfer_out)$/i.test(String(row.category || ''))
    && row.reference && String(row.date || row.txn_date || '').slice(0, 10) >= minimum
    && !claimed.has(String(row.id))
    && (!String(row.customerId || row.customer_id || '') || String(row.customerId || row.customer_id) === String(allowCustomerId)))
    .sort((a, b) => String(b.txnAt || b.txn_at || b.date || b.txn_date).localeCompare(String(a.txnAt || a.txn_at || a.date || a.txn_date)))
}

export function recentUnclaimedExpense(transactions, families, today, days = 30) {
  const cutoff = new Date(`${today}T00:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - days)
  const minimum = cutoff.toISOString().slice(0, 10)
  const claimed = new Set((families || []).map((row) => String(row.paymentBankTransactionId || row.payment_bank_transaction_id || '')).filter(Boolean))
  return (transactions || []).filter((row) => Number(row.amount) < 0
    && !/^(transfer_in|internal_transfer_out)$/i.test(String(row.category || ''))
    && row.reference && String(row.date || row.txn_date || '').slice(0, 10) >= minimum
    && !claimed.has(String(row.id)))
    .sort((a, b) => String(b.txnAt || b.txn_at || b.date || b.txn_date).localeCompare(String(a.txnAt || a.txn_at || a.date || a.txn_date)))
}

export function comboAmount(products, selected, months) {
  const monthly = selected.reduce((sum, name) => sum + (Number(products.find((row) => row.name === name)?.price) || 0), 0)
  const discount = selected.length > 1 && Number(months) >= 2 ? 20 : 0
  return { amount: Math.max(0, monthly * Number(months || 0) - discount), discount }
}

export function dueLabel(dueDate, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(today || '')) return ''
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000)
  if (days < 0) return ''
  if (days === 0) return 'Due'
  if (days % 7 === 0) return `${days / 7}W due`
  return `${days}D due`
}
