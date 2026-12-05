export function findOwnerByNameOrEmail(owners, name, email) {
  const normalizedName = String(name || '').trim().toLocaleLowerCase()
  const normalizedEmail = String(email || '').trim().toLocaleLowerCase()
  if (normalizedEmail) {
    const byEmail = (owners || []).find((owner) => String(owner.email || '').trim().toLocaleLowerCase() === normalizedEmail)
    if (byEmail) return byEmail
  }
  if (!normalizedName) return null
  const byName = (owners || []).find((owner) => String(owner.name || '').trim().toLocaleLowerCase() === normalizedName)
  if (!byName) return null
  const recordedEmail = String(byName.email || '').trim().toLocaleLowerCase()
  return normalizedEmail && recordedEmail && normalizedEmail !== recordedEmail ? null : byName
}
