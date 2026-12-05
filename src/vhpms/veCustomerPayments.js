import { monthlyDate } from './veCalendarAllocations.js'

export function matchCustomerPayment(reference, transactions, customers = []) {
  const id = String(reference || '').trim()
  if (!id) throw new Error('Enter the transaction ID from Funds.')
  const matches = (transactions || []).filter((row) => String(row.reference || '').trim().toLowerCase() === id.toLowerCase())
  if (matches.length !== 1) throw new Error(matches.length ? 'This transaction ID matches multiple fund entries. Use a unique ID in Funds.' : 'No fund transaction has this ID. Add it in Funds first.')
  const payment = matches[0]
  if (Number(payment.amount) <= 0 || /^(transfer_in|internal_transfer_out)$/i.test(String(payment.category || ''))) throw new Error('Choose an income transaction, not an expense or transfer.')
  if (customers.some((customer) => String(customer.paymentBankTransactionId || customer.payment_bank_transaction_id || '') === String(payment.id))) throw new Error('This fund transaction is already linked to a customer.')
  const months = Number(payment.monthsPaid || payment.months_paid || 1)
  const dueDate = monthlyDate(payment.date || payment.txn_date, Number.isInteger(months) && months > 0 ? months : 1)
  if (!dueDate) throw new Error('The fund transaction needs a valid payment date.')
  return { id: payment.id, reference: String(payment.reference || '').trim(), dueDate, date: payment.date || payment.txn_date, amount: Number(payment.amount) }
}

export function matchPlanExpense(reference, transactions, products = []) {
  const id = String(reference || '').trim()
  if (!id) throw new Error('Enter the expense transaction ID from Funds.')
  const matches = (transactions || []).filter((row) => String(row.reference || '').trim().toLowerCase() === id.toLowerCase())
  if (matches.length !== 1) throw new Error(matches.length ? 'This transaction ID matches multiple fund entries. Use a unique ID in Funds.' : 'No fund transaction has this ID. Add the expense in Funds first.')
  const expense = matches[0]
  if (Number(expense.amount) >= 0 || /^(transfer_in|internal_transfer_out)$/i.test(String(expense.category || ''))) throw new Error('Choose an expense transaction, not income or transfer.')
  if (products.some((product) => String(product.activationBankTransactionId || product.activation_bank_transaction_id || '') === String(expense.id))) throw new Error('This expense is already linked to a plan.')
  return { id: expense.id, reference: String(expense.reference || '').trim() }
}
