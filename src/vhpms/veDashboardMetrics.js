import { familyDisplayId } from './veFamilyIds.js'

// All comparisons stay within one currency. A USD balance is never ranked
// against a ZMW balance without an observed conversion transaction.
export function accountPerformance(accounts, transactions, start = '', end = '') {
  return (accounts || []).map((account) => {
    const rows = (transactions || []).filter((row) => row.accountId === account.id && (!start || row.date >= start) && (!end || row.date <= end))
    const external = rows.filter((row) => (!row.transferGroup || row.category === 'Transaction fees') && !/^(internal_transfer_out|transfer_in)$/i.test(row.category || ''))
    return {
      ...account,
      activity: rows.length,
      income: external.reduce((sum, row) => sum + Math.max(Number(row.amount) || 0, 0), 0),
      expenses: external.reduce((sum, row) => sum + Math.max(-(Number(row.amount) || 0), 0), 0),
    }
  })
}

export function accountLeaders(rows, currency) {
  const sameCurrency = (rows || []).filter((row) => row.currency === currency)
  const leader = (field) => [...sameCurrency].filter((row) => row[field] != null && (field === 'balance' || row[field] > 0)).sort((a, b) => b[field] - a[field])[0] || null
  return { active: leader('activity'), income: leader('income'), expenses: leader('expenses'), cash: leader('balance') }
}

// A current slot is only a current association; it is not proof of the
// historical allocation of an older payment.
export function transactionAssociation(row, familyAccounts) {
  if (row.familyAccountId) {
    const account = (familyAccounts || []).find((item) => String(item.id) === String(row.familyAccountId))
    return `${familyDisplayId(account?.id || row.familyAccountId)} · ${row.slot ? `slot ${row.slot}` : 'slot not recorded'}`
  }
  if (!row.cid) return 'Not linked'
  const matches = (familyAccounts || []).flatMap((account) => (account.members || []).filter((member) => member.cid === row.cid).map((member) => ({ account, member })))
  if (matches.length !== 1) return matches.length ? 'Multiple current slots' : 'No current slot'
  return `${familyDisplayId(matches[0].account.id)} · slot ${matches[0].member.slot}`
}

// Revenue LTV is observed customer payments, never a forecast of future value.
export function observedRevenueLtv(income) {
  const paid = (income || []).filter((row) => row.cid && Number(row.amount) > 0)
  const customers = new Set(paid.map((row) => row.cid)).size
  return customers ? paid.reduce((sum, row) => sum + Number(row.amount), 0) / customers : null
}

export function ltvCacStatus(ltv, cac) {
  if (ltv == null || cac == null || cac <= 0) return 'insufficient-data'
  return ltv >= 3 * cac ? 'meets-target' : 'below-target'
}
