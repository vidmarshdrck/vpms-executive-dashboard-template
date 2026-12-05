export function veProductName(value) {
  const name = String(value || '').trim()
  return /^(netflix|netflix 4khd)$/i.test(name) ? 'Netflix 4K HD' : name
}
