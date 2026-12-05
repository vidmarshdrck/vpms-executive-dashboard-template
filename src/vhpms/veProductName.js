export function veProductName(value) {
  const name = String(value || '').trim()
  return /^netflix(?:\s+4k\s*hd)?$/i.test(name) ? 'Netflix 4KHD' : name
}
