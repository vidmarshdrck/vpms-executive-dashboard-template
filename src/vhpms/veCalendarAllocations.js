export function monthlyDate(paymentDate, offset) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(paymentDate || ''))
  if (!match) return ''
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const target = new Date(Date.UTC(year, month - 1 + offset, 1))
  if (Number.isNaN(target.getTime()) || month < 1 || month > 12 || day < 1 || day > 31) return ''
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

// This is a calendar projection only. Each underlying order or bank movement
// stays as one recorded payment on the date received.
export function monthlyPaymentAllocations(movements) {
  return (movements || []).flatMap((row) => {
    const months = Number(row.months)
    if (!['Order', 'Bank'].includes(row.source) || row.direction !== 'in' || !Number.isInteger(months) || months < 2 || months > 36) return [row]
    const cents = Math.round((Number(row.amount) || 0) * 100)
    if (cents <= 0 || !monthlyDate(row.date, months - 1)) return [row]
    const each = Math.floor(cents / months)
    return Array.from({ length: months }, (_, index) => ({
      ...row,
      id: `${row.id}-allocation-${index + 1}`,
      sourceTransactionId: row.id,
      date: monthlyDate(row.date, index),
      amount: (index === months - 1 ? cents - each * (months - 1) : each) / 100,
      allocationLabel: `Month ${index + 1} of ${months}`,
    }))
  })
}
