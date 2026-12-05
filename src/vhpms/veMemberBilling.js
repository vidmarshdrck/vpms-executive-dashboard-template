import { monthlyDate } from './veCalendarAllocations.js'
import { veProductName } from './veProductName.js'

function names(value) {
  return (Array.isArray(value) ? value : String(value || '').split(/\s*(?:\+|&|,)\s*/))
    .map((name) => String(name || '').trim()).filter(Boolean)
}

function uniqueNames(values) {
  return [...new Map(values.map((name) => [name.toLowerCase(), name])).values()]
}

export function memberBilling(customer, plan, orders = [], bankTransactions = []) {
  const dueDate = customer?.dueDate || 'Not dated'
  if (!customer) return { dueDate, paidProducts: [], monthsPaid: null, comboDiscount: 0 }
  const matchingOrders = orders.filter((row) => String(row.cid || '') === customer.id && Number(row.amount) > 0 && names(row.product).some((name) => veProductName(name).toLowerCase() === veProductName(plan).toLowerCase()))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.txn_at || '').localeCompare(String(a.txn_at || '')))
  const latest = matchingOrders[0]
  if (latest) {
    const reference = String(latest.transaction_id || '').trim()
    const purchase = reference
      ? orders.filter((row) => String(row.cid || '') === customer.id && String(row.transaction_id || '').trim() === reference && String(row.date || '').slice(0, 10) === String(latest.date || '').slice(0, 10) && Number(row.amount) > 0)
      : [latest]
    const paidProducts = uniqueNames(purchase.flatMap((row) => names(row.product).map(veProductName)))
    const monthsPaid = Number(latest.months) || 1
    return {
      dueDate: monthlyDate(String(latest.date || '').slice(0, 10), monthsPaid) || dueDate,
      paidProducts,
      monthsPaid,
      comboDiscount: paidProducts.length >= 2 && purchase.every((row) => Number(row.months) >= 2) ? 20 : 0,
    }
  }
  const bank = bankTransactions.find((row) => String(row.id) === customer.paymentBankTransactionId && Number(row.amount) > 0)
  const products = names(customer.paymentProducts).map(veProductName)
  if (bank && products.some((name) => veProductName(name).toLowerCase() === veProductName(plan).toLowerCase())) {
    const monthsPaid = Number(bank.months_paid) || 1
    return { dueDate, paidProducts: products, monthsPaid, comboDiscount: products.length >= 2 && monthsPaid >= 2 ? 20 : 0 }
  }
  return { dueDate, paidProducts: [], monthsPaid: null, comboDiscount: 0 }
}
