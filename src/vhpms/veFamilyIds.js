export function familyDisplayId(id) {
  const value = String(id ?? '').trim()
  if (!value) return '—'
  return /^\d+$/.test(value) ? `F${value.padStart(3, '0')}` : value
}
