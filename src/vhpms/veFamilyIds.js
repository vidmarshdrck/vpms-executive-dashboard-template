export function familyDisplayId(id) {
  const value = String(id ?? '').trim()
  if (!value) return '—'
  return /^\d+$/.test(value) ? `FV${value.padStart(3, '0')}` : value
}
