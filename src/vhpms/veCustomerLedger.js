import { monthlyDate } from './veCalendarAllocations.js'

function dayDifference(paid, due) {
  const a = Date.parse(`${paid}T00:00:00Z`)
  const b = Date.parse(`${due}T00:00:00Z`)
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null
}

export function customerPaymentRows(customer, income) {
  const payments = (income || []).filter((row) => row.cid === customer?.id && row.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(row.date))
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.txnAt || '').localeCompare(String(a.txnAt || '')))
  const latestId = payments[0]?.id
  return payments.flatMap((payment) => {
    const months = Number.isInteger(payment.months) && payment.months > 0 && payment.months <= 36 ? payment.months : 1
    const totalCents = Math.round(payment.amount * 100)
    const baseCents = Math.floor(totalCents / months)
    const estimatedFirstDue = payment.id === latestId && /^\d{4}-\d{2}-\d{2}$/.test(customer?.dueDate || '')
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
