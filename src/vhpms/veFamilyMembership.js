export function availableFamilySlots(account) {
  const total = Math.min(5, Math.max(0, Number(account?.slotsTotal ?? account?.slots_total) || 0))
  const taken = new Set(account?.members ? account.members.map((member) => Number(member.slot)) : Array.from({ length: 5 }, (_, index) => account?.[`slot_${index + 1}`] ? index + 1 : null).filter(Boolean))
  return Array.from({ length: total }, (_, index) => index + 1).filter((slot) => !taken.has(slot))
}

export function sameProductDestinations(accounts, source, cid) {
  return (accounts || []).filter((account) => String(account.id ?? account.fid) !== String(source.id ?? source.fid)
    && String(account.plan ?? account.product ?? '').trim().toLowerCase() === String(source.plan ?? source.product ?? '').trim().toLowerCase()
    && availableFamilySlots(account).length > 0
    && !(account.members || []).some((member) => String(member.cid) === String(cid))
    && !Array.from({ length: 5 }, (_, index) => account[`slot_${index + 1}`]).some((memberId) => String(memberId || '') === String(cid)))
}

export function disconnectPreviewCustomer(familyAccounts, customers, cid) {
  return {
    familyAccounts: familyAccounts.map((row) => {
      const updated = { ...row }
      for (let index = 1; index <= 5; index += 1) if (String(updated[`slot_${index}`] || '') === String(cid)) updated[`slot_${index}`] = null
      updated.slots_taken = Array.from({ length: 5 }, (_, index) => updated[`slot_${index + 1}`]).filter(Boolean).length
      return updated
    }),
    customers: customers.map((row) => String(row.cid) === String(cid) ? { ...row, status: 'DISCONNECTED' } : row),
  }
}

export function changePreviewFamilyMember(familyAccounts, customers, sourceId, slot, cid, targetId = '', requestedSlot = null) {
  const source = familyAccounts.find((row) => String(row.fid) === String(sourceId))
  if (!source || !Number.isInteger(Number(slot)) || Number(slot) < 1 || Number(slot) > 5 || String(source[`slot_${slot}`] || '') !== String(cid)) throw new Error('The customer is no longer in that slot. Refresh and try again.')
  const target = targetId ? familyAccounts.find((row) => String(row.fid) === String(targetId)) : null
  if (targetId && (!target || !sameProductDestinations(familyAccounts, source, cid).includes(target))) throw new Error('Choose another available account for the same product.')
  const freeSlots = target ? availableFamilySlots(target) : []
  const targetSlot = target ? requestedSlot == null ? freeSlots[0] : Number(requestedSlot) : null
  if (target && !freeSlots.includes(targetSlot)) throw new Error('Choose an available destination slot.')
  if (!target) {
    const nextAccounts = familyAccounts.map((row) => row === source ? {
      ...row,
      [`slot_${slot}`]: null,
      slots_taken: Array.from({ length: 5 }, (_, index) => index + 1 === Number(slot) ? null : row[`slot_${index + 1}`]).filter(Boolean).length,
    } : row)
    const stillSeated = nextAccounts.some((row) => Array.from({ length: 5 }, (_, index) => row[`slot_${index + 1}`]).some((memberId) => String(memberId || '') === String(cid)))
    return { familyAccounts: nextAccounts, customers: customers.map((row) => String(row.cid) === String(cid) ? { ...row, status: stillSeated ? 'CONNECTED' : 'DISCONNECTED' } : row), targetSlot: null }
  }
  const nextAccounts = familyAccounts.map((row) => {
    if (row === source) return { ...row, [`slot_${slot}`]: null, slots_taken: Math.max(0, Array.from({ length: 5 }, (_, index) => row[`slot_${index + 1}`]).filter(Boolean).length - 1) }
    if (row === target) return { ...row, [`slot_${targetSlot}`]: cid, slots_taken: Array.from({ length: 5 }, (_, index) => row[`slot_${index + 1}`]).filter(Boolean).length + 1 }
    return row
  })
  const nextCustomers = customers.map((row) => String(row.cid) === String(cid) ? { ...row, status: target ? 'CONNECTED' : 'DISCONNECTED' } : row)
  return { familyAccounts: nextAccounts, customers: nextCustomers, targetSlot }
}
