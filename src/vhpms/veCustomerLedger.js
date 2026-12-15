import { monthlyDate } from './veCalendarAllocations.js'

function dayDifference(paid, due) {
  const a = Date.parse(`${paid}T00:00:00Z`)
  const b = Date.parse(`${due}T00:00:00Z`)
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null
}

export function customerPaymentRows(customer, income, bankTransactions = [], customers = [], products = []) {
  const recorded = (income || []).filter((row) => row.cid === customer?.id && row.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(row.date))
  const known = new Map(products.map((item) => [item.name.toLowerCase(), item]))
  const name = String(customer?.name || '').trim().toLowerCase()
  const uniqueName = name && customers.filter((item) => String(item.name || '').trim().toLowerCase() === name).length === 1
  const bankPayments = (bankTransactions || []).flatMap((bank) => {
    if (bank.amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(bank.date) || /transfer/i.test(bank.category || '')) return []
    const linkedById = Boolean(bank.customerId && String(bank.customerId) === String(customer.id)) || String(customer?.paymentBankTransactionId || '') === String(bank.id)
    if (!linkedById && !(uniqueName && !bank.customerId && String(bank.description || '').trim().toLowerCase() === name)) return []
    if (recorded.some((row) => row.reference && row.reference.toLowerCase() === String(bank.reference || '').toLowerCase() && row.date === bank.date)) return []
    const names = String(bank.category || '').split(/\s+\+\s+/).map((part) => known.get(part.toLowerCase())?.name || part).filter(Boolean)
    const weights = names.map((part) => Number(known.get(part.toLowerCase())?.price) || 1)
    const totalWeight = weights.reduce((sum, value) => sum + value, 0)
    let allocated = 0
    return names.map((part, index) => {
      const cents = index === names.length - 1 ? Math.round(bank.amount * 100) - allocated : Math.round(bank.amount * 100 * weights[index] / totalWeight)
      allocated += cents
      return { id: `bank-${bank.id}-${index}`, cid: customer.id, date: bank.date, txnAt: bank.txnAt, category: part, amount: cents / 100, months: bank.monthsPaid, reference: bank.reference, dueAtPayment: bank.dueAtPayment }
    })
  })
  const payments = [...recorded, ...bankPayments]
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.txnAt || '').localeCompare(String(a.txnAt || '')))
  const latestKey = payments[0]?.reference || payments[0]?.id
  const latestDate = payments[0]?.date
  return payments.flatMap((payment) => {
    const months = Number.isInteger(payment.months) && payment.months > 0 && payment.months <= 36 ? payment.months : 1
    const totalCents = Math.round(payment.amount * 100)
    const baseCents = Math.floor(totalCents / months)
    const estimatedFirstDue = /^\d{4}-\d{2}-\d{2}$/.test(payment.dueAtPayment || '') ? payment.dueAtPayment
      : payment.date === latestDate && (payment.reference || payment.id) === latestKey && /^\d{4}-\d{2}-\d{2}$/.test(customer?.dueDate || '')
        ? monthlyDate(customer.dueDate, -months) : ''
    return Array.from({ length: months }, (_, index) => {
      const dueDate = estimatedFirstDue ? monthlyDate(estimatedFirstDue, index) : ''
      const days = dueDate ? dayDifference(payment.date, dueDate) : null
      return {
        id: `${payment.id}-${index}`,
        paidDate: payment.date,
        product: payment.category,
        period: monthlyDate(payment.date, index).slice(0, 7),
        amount: (index === months - 1 ? totalCents - baseCents * (months - 1) : baseCents) / 100,
        dueDate,
        days,
        timing: days == null ? 'Due date unavailable' : days > 0 ? `${days} days early` : days < 0 ? `${Math.abs(days)} days late` : 'On due date',
        reference: payment.reference || '—',
      }
    })
  })
}
